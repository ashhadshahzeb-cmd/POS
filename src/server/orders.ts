import { addDays } from "@/lib/dates";
import { balanceDue, calculateBill, discountShareBps, paymentStatusOf } from "@/lib/pricing";
import type { Settings } from "@/lib/settings-schema";
import { canMove, OPEN_STATUSES, SOLD_STATUSES, type OrderStatus } from "@/lib/workflow";
import { audit, publish } from "./audit";
import { can, need, needOrApproval, newToken, type Actor } from "./auth";
import { costInclude, unitCostOf } from "./costing";
import { db, lockOrder, type Prisma, type Tx } from "./db";
import { AppError, conflict, forbidden, notFound } from "./errors";
import { lockKey, nextOrderNumber, nextReceiptNumber } from "./numbering";
import type { OrderInput, OrderPatch, PaymentInput } from "./schemas";
import { getSettings, today } from "./settings";
import { settleUnsold, syncStock } from "./stock";

const isOpen = (s: OrderStatus) => (OPEN_STATUSES as readonly string[]).includes(s);
const isSold = (s: OrderStatus) => (SOLD_STATUSES as readonly string[]).includes(s);
const nameOf = (o: { orderNumber: string | null }) => o.orderNumber ?? "draft";

// ───────────── Building an order ─────────────

/** Prices always come from the database. Whatever the browser believes an item costs is ignored. */
async function buildItems(tx: Tx, items: OrderInput["items"], opts: { online?: boolean; round?: number } = {}) {
  const variants = await tx.productVariant.findMany({
    where: { id: { in: items.map((i) => i.variantId) } },
    include: { ...costInclude, product: { include: { ...costInclude.product.include, addons: { include: { addon: { include: { recipe: { include: { inventoryItem: true } } } } } } } } },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  return items.map((i) => {
    const v = byId.get(i.variantId);
    if (!v || v.deletedAt || v.product.deletedAt) throw new AppError("An item in this order is no longer on the menu. Remove it and try again.");
    const p = v.product;
    if (!v.isAvailable || !p.isAvailable || p.isHidden || !p.category.isActive || (opts.online && !p.showOnline))
      throw new AppError(`${p.name} is not available right now.`, 409, "UNAVAILABLE");
    const addons = [...new Set(i.addonIds)].map((aid) => {
      const a = p.addons.find((x) => x.addonId === aid)?.addon;
      if (!a || !a.isActive || a.deletedAt) throw new AppError(`An extra chosen for ${p.name} is not available.`, 409, "UNAVAILABLE");
      return a;
    });
    const addonsPrice = addons.reduce((s, a) => s + a.price, 0);
    return {
      productId: p.id, variantId: v.id, productName: p.name, categoryName: p.category.name,
      variantName: v.name === "Regular" ? null : v.name,
      unitPrice: v.price, addonsPrice, quantity: i.quantity, lineTotal: (v.price + addonsPrice) * i.quantity,
      unitCost: unitCostOf(v, addons), note: i.note, round: opts.round ?? 1,
      addons: { create: addons.map((a) => ({ addonId: a.id, name: a.name, price: a.price })) },
    } satisfies Prisma.OrderItemUncheckedCreateWithoutOrderInput;
  });
}

/** Recomputes every total from the saved lines. All edits go through here. */
async function recalculate(tx: Tx, orderId: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { where: { voidedAt: null } }, charges: true } });
  const bill = calculateBill({
    lines: o.items,
    discount: o.discountType ? { type: o.discountType, value: o.discountValue } : null,
    charges: o.charges,
    tax: { rateBps: o.taxRateBps, inclusive: o.taxInclusive, onDelivery: o.taxOnDelivery },
    deliveryFee: o.deliveryFee,
  });
  if (bill.total < o.paidTotal)
    throw conflict("The customer has already paid more than the new total. Refund the difference first, then make this change.");
  return tx.order.update({
    where: { id: orderId },
    data: {
      ...bill,
      costTotal: o.items.reduce((s, i) => s + (i.unitCost ?? 0) * i.quantity, 0),
      costComplete: o.items.every((i) => i.unitCost !== null),
      paymentStatus: paymentStatusOf({ total: bill.total, paidTotal: o.paidTotal, refundedTotal: o.refundedTotal }),
    },
  });
}

async function authorizeDiscount(tx: Tx, actor: Actor, s: Settings, subtotal: number, d: NonNullable<OrderInput["discount"]>) {
  if (d.value === 0) return;
  const { discountAmount } = calculateBill({ lines: [{ unitPrice: subtotal, quantity: 1 }], discount: d });
  if (s.discount.requireReason && !d.reason) throw new AppError("Give a reason for the discount.");
  // A percentage is judged as entered: rounding to a whole rupee must not tip it over or under the limit.
  const share = d.type === "PERCENT" ? d.value : discountShareBps(subtotal, discountAmount);
  if (share > s.discount.maxBps)
    await needOrApproval(tx, actor, "orders.discount_any", `discount above ${s.discount.maxBps / 100}%`);
  else if (!can(actor, "orders.discount_any")) await needOrApproval(tx, actor, "orders.discount", "discount");
}

/** Links repeat callers by phone. Existing details are only filled in, never overwritten. */
async function linkCustomer(tx: Tx, o: { customerPhone: string | null; customerName: string | null }) {
  const phone = o.customerPhone?.replace(/[\s-]/g, "");
  if (!phone) return null;
  const c = await tx.customer.upsert({
    where: { phone }, update: {},
    create: { phone, name: o.customerName },
  });
  if (!c.name && o.customerName) await tx.customer.update({ where: { id: c.id }, data: { name: o.customerName } });
  return c.id;
}

async function claimTable(tx: Tx, tableId: string | null | undefined, exceptOrderId?: string) {
  if (!tableId) throw new AppError("Choose a table for a dine-in order.");
  const [table] = await tx.$queryRaw<{ id: string; name: string; isActive: boolean; deletedAt: Date | null }[]>`
    SELECT id, name, "isActive", "deletedAt" FROM "DiningTable" WHERE id = ${tableId} FOR UPDATE`;
  if (!table || !table.isActive || table.deletedAt) throw new AppError("That table is not in use.");
  const busy = await tx.order.findFirst({ where: { tableId, type: "DINE_IN", status: { in: [...OPEN_STATUSES] }, id: { not: exceptOrderId } } });
  if (busy) throw new AppError(`Table ${table.name} already has open order ${busy.orderNumber}. Add the items to that order instead.`, 409, "TABLE_BUSY");
  return table;
}

const headerOf = (input: OrderInput) => ({
  type: input.type,
  tableId: input.type === "DINE_IN" ? input.tableId ?? null : null,
  customerName: input.customerName, customerPhone: input.customerPhone,
  notes: input.notes, internalNotes: input.internalNotes, isPriority: input.isPriority,
  discountType: input.discount?.value ? input.discount.type : null,
  discountValue: input.discount?.value ?? 0,
  discountReason: input.discount?.value ? input.discount.reason : null,
});
const taxOf = (s: Settings) => s.tax.enabled
  ? { taxName: s.tax.name, taxRateBps: s.tax.rateBps, taxInclusive: s.tax.inclusive }
  : { taxName: null, taxRateBps: 0, taxInclusive: false };

/** Saves or replaces a parked cart. Nothing reaches the kitchen and no number is used up. */
export async function saveDraft(actor: Actor, input: OrderInput & { draftId?: string | null; status: "DRAFT" | "HELD"; heldLabel: string | null }) {
  if (!input.items.length) throw new AppError("Add at least one item first.");
  return db.$transaction(async (tx) => {
    const s = await getSettings(tx);
    if (input.draftId) await removeDraft(tx, input.draftId);
    const items = await buildItems(tx, input.items);
    const o = await tx.order.create({
      data: {
        ...headerOf(input), ...taxOf(s), status: input.status, heldLabel: input.heldLabel, publicToken: newToken(),
        cashierId: actor.id,
        items: { create: items }, charges: { create: input.charges },
      },
    });
    return recalculate(tx, o.id);
  });
}

async function removeDraft(tx: Tx, id: string) {
  await lockOrder(tx, id);
  const o = await tx.order.findUnique({ where: { id } });
  if (!o) return;
  if (o.status !== "DRAFT" && o.status !== "HELD") throw conflict("This saved order was already placed.");
  await tx.order.delete({ where: { id } });
}
export const deleteDraft = (id: string) => db.$transaction((tx) => removeDraft(tx, id));

export type PlaceOptions = { idempotencyKey: string; draftId?: string | null; payments?: PaymentInput[]; online?: boolean };

/** Places an order. The same idempotency key always returns the same order, however often it is sent. */
export async function placeOrder(actor: Actor | null, input: OrderInput, opts: PlaceOptions) {
  if (!input.items.length) throw new AppError("Add at least one item first.");
  if (!actor && !opts.online) throw forbidden();
  return db.$transaction(async (tx) => {
    await lockKey(tx, `place:${opts.idempotencyKey}`);
    const existing = await tx.order.findUnique({ where: { idempotencyKey: opts.idempotencyKey } });
    if (existing) return { order: existing, duplicate: true };

    const s = await getSettings(tx);
    if (input.type === "DINE_IN") await claimTable(tx, input.tableId, opts.draftId ?? undefined);
    if (opts.draftId) await removeDraft(tx, opts.draftId);

    const items = await buildItems(tx, input.items, { online: opts.online });
    if (actor) {
      if (input.discount) await authorizeDiscount(tx, actor, s, items.reduce((n, i) => n + i.lineTotal, 0), input.discount);
      if (input.charges.length) await needOrApproval(tx, actor, "orders.charge", "custom charge");
    }
    const businessDate = today(s);
    const now = new Date();
    const accepted = !opts.online && s.kitchen.autoAcceptPos;
    const order = await tx.order.create({
      data: {
        ...headerOf(input), ...taxOf(s),
        status: accepted ? "ACCEPTED" : "PENDING", source: opts.online ? "ONLINE" : "POS",
        idempotencyKey: opts.idempotencyKey, publicToken: newToken(),
        orderNumber: await nextOrderNumber(tx, s, businessDate), receiptNumber: await nextReceiptNumber(tx, s),
        customerId: await linkCustomer(tx, input), cashierId: actor?.id, businessDate,
        placedAt: now, acceptedAt: accepted ? now : null, estimatedReadyAt: new Date(now.getTime() + s.online.prepMinutes * 60_000),
        items: { create: items }, charges: { create: opts.online ? [] : input.charges },
        history: { create: { toStatus: accepted ? "ACCEPTED" : "PENDING", userId: actor?.id, note: opts.online ? "Placed online by the customer" : null } },
      },
    });
    await recalculate(tx, order.id);
    await audit(tx, actor, "order.placed", "Order", order.id, `Order ${order.orderNumber} placed`, { items: items.length, discount: input.discount ?? undefined });
    if (opts.payments?.length && actor) await recordPayments(tx, actor, s, order.id, opts.payments, opts.idempotencyKey);
    await syncStock(tx, actor, s, order.id);
    await publish(tx, { t: "order", id: order.id, status: order.status, isNew: true });
    return { order: await recalculate(tx, order.id), duplicate: false };
  });
}

// ───────────── Changing a placed order ─────────────

async function openOrder(tx: Tx, actor: Actor, id: string) {
  await lockOrder(tx, id);
  const o = await tx.order.findUnique({ where: { id } });
  if (!o) throw notFound("Order");
  await assertVisible(tx, actor, o);
  return o;
}

export async function addItems(actor: Actor, orderId: string, items: OrderInput["items"], idempotencyKey: string) {
  need(actor, "orders.edit");
  if (!items.length) throw new AppError("Add at least one item first.");
  return db.$transaction(async (tx) => {
    const o = await openOrder(tx, actor, orderId);
    const key = `add:${idempotencyKey}`;
    if (await tx.requestKey.findUnique({ where: { key } })) return o;
    if (!["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(o.status)) throw conflict("Items can only be added while the order is open.");
    await tx.requestKey.create({ data: { key, entityId: orderId } });
    const s = await getSettings(tx);
    const last = await tx.orderItem.aggregate({ where: { orderId }, _max: { round: true } });
    const built = await buildItems(tx, items, { round: (last._max.round ?? 0) + 1 });
    for (const data of built) await tx.orderItem.create({ data: { ...data, orderId } });
    // Food already plated stays marked as prepared; the kitchen sees only the new items as outstanding.
    if (o.status === "READY") {
      await tx.order.update({ where: { id: orderId }, data: { status: "PENDING", readyAt: null } });
      await tx.orderStatusHistory.create({ data: { orderId, fromStatus: "READY", toStatus: "PENDING", userId: actor.id, note: "Items added" } });
    }
    const updated = await recalculate(tx, orderId);
    await syncStock(tx, actor, s, orderId);
    await audit(tx, actor, "order.items_added", "Order", orderId, `Items added to ${nameOf(o)}`, built.map((b) => ({ item: b.productName, quantity: b.quantity })));
    await publish(tx, { t: "order", id: orderId, status: updated.status, isNew: true });
    return updated;
  });
}

/** Removes some or all of a line. A line on the bill can stand for several rows when the item was ordered more than once. */
export async function voidItem(actor: Actor, orderId: string, itemId: string, input: { quantity: number; reason: string; expectedQuantity: number; alsoItemIds?: string[] }) {
  need(actor, "orders.edit");
  return db.$transaction(async (tx) => {
    const o = await openOrder(tx, actor, orderId);
    if (!["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(o.status)) throw conflict("Items can only be removed while the order is open.");
    const ids = [...new Set([itemId, ...(input.alsoItemIds ?? [])])];
    const rows = await tx.orderItem.findMany({ where: { id: { in: ids }, orderId, voidedAt: null }, include: { addons: true }, orderBy: { createdAt: "desc" } });
    if (!rows.length) throw notFound("Item");
    // A repeated tap sends the old quantity, which no longer matches, so nothing is removed twice.
    const have = rows.reduce((n, i) => n + i.quantity, 0);
    if (rows.length !== ids.length || have !== input.expectedQuantity) throw conflict("This order just changed. Check it and try again.");
    if (input.quantity > have) throw new AppError("That is more than the order contains.");
    const live = await tx.orderItem.aggregate({ where: { orderId, voidedAt: null }, _sum: { quantity: true } });
    if (live._sum.quantity === input.quantity) throw new AppError("This is the last item. Cancel the order instead.");

    // Food the kitchen has not started goes first, so nothing is counted as wasted without need.
    const startedOf = (i: { preparedAt: Date | null }) => !!i.preparedAt || o.status === "PREPARING" || o.status === "READY";
    let left = input.quantity;
    const parts = [...rows].sort((x, y) => Number(startedOf(x)) - Number(startedOf(y))).flatMap((item) => {
      const take = Math.min(left, item.quantity);
      left -= take;
      return take ? [{ item, take, started: startedOf(item) }] : [];
    });
    if (parts.some((p) => p.started)) await needOrApproval(tx, actor, "orders.void_item", "remove an item the kitchen has started");
    const s = await getSettings(tx);
    const voided = { voidedAt: new Date(), voidedById: actor.id, voidReason: input.reason };
    for (const { item, take, started } of parts) {
      const how = started ? "WASTE" : "RESTOCK";
      if (take === item.quantity) {
        await settleUnsold(tx, actor, s, orderId, item, take, how, input.reason);
        await tx.orderItem.update({ where: { id: item.id }, data: voided });
        continue;
      }
      const unit = item.unitPrice + item.addonsPrice, keep = item.quantity - take;
      const { id: _, addons, ...copy } = item;
      const row = await tx.orderItem.create({
        data: { ...copy, ...voided, quantity: take, lineTotal: unit * take, stockDeductedQty: 0,
          addons: { create: addons.map((a) => ({ addonId: a.addonId, name: a.name, price: a.price })) } },
      });
      await settleUnsold(tx, actor, s, orderId, item, take, how, input.reason, row.id);
      await tx.orderItem.update({ where: { id: item.id }, data: { quantity: keep, lineTotal: unit * keep } });
    }
    const updated = await recalculate(tx, orderId);
    await audit(tx, actor, "order.item_removed", "Order", orderId, `${input.quantity} × ${rows[0].productName} removed from ${nameOf(o)}`, { reason: input.reason, wasted: parts.reduce((n, p) => n + (p.started ? p.take : 0), 0) });
    await publish(tx, { t: "order", id: orderId, status: updated.status });
    return updated;
  });
}

export async function updateOrder(actor: Actor, orderId: string, p: OrderPatch) {
  need(actor, "orders.edit");
  return db.$transaction(async (tx) => {
    const o = await openOrder(tx, actor, orderId);
    if (!isOpen(o.status)) throw conflict("This order is closed and can no longer be changed.");
    const s = await getSettings(tx);
    const data: Prisma.OrderUncheckedUpdateInput = {};
    for (const k of ["customerName", "customerPhone", "notes", "internalNotes", "isPriority"] as const)
      if (p[k] !== undefined) Object.assign(data, { [k]: p[k] });
    if (p.tableId && o.type === "DINE_IN" && p.tableId !== o.tableId) { await claimTable(tx, p.tableId, orderId); data.tableId = p.tableId; }
    if (p.discount !== undefined) {
      if (p.discount?.value) await authorizeDiscount(tx, actor, s, o.subtotal, p.discount);
      data.discountType = p.discount?.value ? p.discount.type : null;
      data.discountValue = p.discount?.value ?? 0;
      data.discountReason = p.discount?.value ? p.discount.reason : null;
    }
    if (p.charges) {
      await needOrApproval(tx, actor, "orders.charge", "custom charge");
      await tx.orderCharge.deleteMany({ where: { orderId } });
      data.charges = { create: p.charges };
    }
    await tx.order.update({ where: { id: orderId }, data });
    const updated = await recalculate(tx, orderId);
    await audit(tx, actor, "order.edited", "Order", orderId, `Order ${nameOf(o)} edited`, { changes: p, totalBefore: o.total, totalAfter: updated.total });
    await publish(tx, { t: "order", id: orderId, status: updated.status });
    return updated;
  });
}

/** Applies a status change with everything that follows from it. The caller has checked permission. */
async function applyStatus(tx: Tx, actor: Actor, s: Settings, orderId: string, to: OrderStatus, note?: string | null) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  if (o.status === to) return o;
  if (!canMove(o.status, to)) throw conflict(`This order is ${s.statuses[o.status].toLowerCase()} and cannot be marked ${s.statuses[to].toLowerCase()}.`);
  const now = new Date();
  const stamp: Prisma.OrderUncheckedUpdateInput =
    to === "ACCEPTED" ? { acceptedAt: now } : to === "PREPARING" ? { preparingAt: now, acceptedAt: o.acceptedAt ?? now, readyAt: null }
    : to === "READY" ? { readyAt: o.readyAt ?? now, acceptedAt: o.acceptedAt ?? now } : to === "COMPLETED" ? { completedAt: now } : {};
  const updated = await tx.order.update({
    where: { id: orderId },
    data: { ...stamp, status: to, ...(isSold(to) && !o.saleDate ? { saleDate: today(s) } : {}) },
  });
  await tx.orderStatusHistory.create({ data: { orderId, fromStatus: o.status, toStatus: to, userId: actor.id, note } });
  if (to === "READY") await tx.orderItem.updateMany({ where: { orderId, preparedAt: null, voidedAt: null }, data: { preparedAt: now } });
  await syncStock(tx, actor, s, orderId);
  if (isSold(to)) await recalculate(tx, orderId);
  await publish(tx, { t: "order", id: orderId, status: to });
  return updated;
}

export async function setStatus(actor: Actor, orderId: string, to: OrderStatus, note?: string | null) {
  return db.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findUnique({ where: { id: orderId } });
    if (!o) throw notFound("Order");
    if (to === "ACCEPTED" ? !can(actor, "kitchen.update") && !can(actor, "pos.use") : to === "PREPARING" || to === "READY" ? !can(actor, "kitchen.update") : false) throw forbidden();
    if (to === "COMPLETED") {
      need(actor, "orders.complete");
      if (o.status !== "COMPLETED" && balanceDue(o) > 0) await needOrApproval(tx, actor, "orders.complete_unpaid", "complete an order with money still owed");
    } else if (!["ACCEPTED", "PREPARING", "READY"].includes(to)) throw new AppError("Use the cancel action for that.");
    return applyStatus(tx, actor, await getSettings(tx), orderId, to, note);
  });
}

/**
 * Ends a table's visit in one step: takes what is owed and completes the order. The guests have eaten,
 * so steps the kitchen did not tap are filled in rather than holding up the bill.
 */
export async function billTable(actor: Actor, orderId: string, input: { payments: PaymentInput[]; expectedTotal: number; idempotencyKey: string }) {
  need(actor, "orders.complete");
  return db.$transaction(async (tx) => {
    const o = await openOrder(tx, actor, orderId);
    if (o.type !== "DINE_IN") throw new AppError("Only a table order can be billed this way.");
    if (o.status === "COMPLETED") {
      const mine = input.payments.length ? await tx.payment.findUnique({ where: { idempotencyKey: `${input.idempotencyKey}:0` } }) : null;
      if (input.payments.length && mine?.orderId !== orderId) throw conflict("This table was already billed. No payment was taken this time.");
      return o;
    }
    if (!["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(o.status)) throw conflict("This order is not open.");
    if (o.total !== input.expectedTotal) throw conflict("This order just changed. Check the bill and try again.");
    const s = await getSettings(tx);
    if (input.payments.length) await recordPayments(tx, actor, s, orderId, input.payments, input.idempotencyKey);
    if (balanceDue(await tx.order.findUniqueOrThrow({ where: { id: orderId } })) > 0) await needOrApproval(tx, actor, "orders.complete_unpaid", "complete an order with money still owed");
    if (o.status !== "READY") await applyStatus(tx, actor, s, orderId, "READY", "Marked ready with the bill");
    await applyStatus(tx, actor, s, orderId, "COMPLETED", "Table billed");
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  });
}

// ───────────── Payments, refunds, cancellation ─────────────

async function recordPayments(tx: Tx, actor: Actor, s: Settings, orderId: string, payments: PaymentInput[], idempotencyKey: string) {
  need(actor, "payments.take");
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  if (!isOpen(o.status) && o.status !== "COMPLETED") throw conflict("Payments cannot be added to this order.");
  if (o.refundedTotal > 0) throw conflict("This order has been refunded. Create a new order instead.");
  const sum = payments.reduce((n, p) => n + p.amount, 0);
  const due = balanceDue(o);
  if (due === 0) throw conflict("This order is already fully paid.");
  if (sum > due) throw conflict("The payment is more than the balance due. Check the amounts.");
  for (const [i, p] of payments.entries()) {
    const method = await tx.paymentMethod.findUnique({ where: { id: p.methodId } });
    if (!method?.isActive) throw new AppError("That payment method is switched off.");
    const cash = method.kind === "CASH";
    if (cash && p.tendered != null && p.tendered < p.amount) throw new AppError("The cash received is less than the amount being paid.");
    await tx.payment.create({
      data: {
        orderId, methodId: method.id, amount: p.amount, tendered: cash ? p.tendered ?? p.amount : null,
        changeGiven: cash && p.tendered != null ? p.tendered - p.amount : 0, reference: p.reference,
        idempotencyKey: `${idempotencyKey}:${i}`, userId: actor.id, businessDate: today(s),
      },
    });
    await audit(tx, actor, "payment.taken", "Order", orderId, `${method.name} payment on ${nameOf(o)}`, { amount: p.amount, reference: p.reference });
  }
  const paidTotal = o.paidTotal + sum;
  await tx.order.update({ where: { id: orderId }, data: { paidTotal, paymentStatus: paymentStatusOf({ ...o, paidTotal }) } });
  await publish(tx, { t: "cash" });
}

export async function takePayment(actor: Actor, orderId: string, payments: PaymentInput[], idempotencyKey: string) {
  need(actor, "payments.take");
  return db.$transaction(async (tx) => {
    const o = await openOrder(tx, actor, orderId);
    const done = await tx.payment.findUnique({ where: { idempotencyKey: `${idempotencyKey}:0` } });
    if (done) {
      if (done.orderId !== orderId) throw conflict("This payment request was already used for another order.");
      return o;
    }
    const s = await getSettings(tx);
    await recordPayments(tx, actor, s, orderId, payments, idempotencyKey);
    await publish(tx, { t: "order", id: orderId, status: o.status });
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  });
}

type RefundInput = { amount: number; methodId: string; reason: string; idempotencyKey: string };

async function applyRefund(tx: Tx, actor: Actor, s: Settings, orderId: string, r: RefundInput) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  // Before the sale, money going back simply undoes a payment. After it, revenue is being returned.
  const isCorrection = !o.saleDate;
  const max = isCorrection ? o.paidTotal : o.paidTotal - o.refundedTotal;
  if (r.amount > max) throw conflict("The refund is more than the customer has paid.");
  const method = await tx.paymentMethod.findUnique({ where: { id: r.methodId } });
  if (!method) throw notFound("Payment method");
  await tx.refund.create({
    data: { orderId, methodId: method.id, amount: r.amount, reason: r.reason, isCorrection, idempotencyKey: r.idempotencyKey, userId: actor.id, businessDate: today(s) },
  });
  const totals = { total: o.total, paidTotal: isCorrection ? o.paidTotal - r.amount : o.paidTotal, refundedTotal: isCorrection ? 0 : o.refundedTotal + r.amount };
  await tx.order.update({ where: { id: orderId }, data: { paidTotal: totals.paidTotal, refundedTotal: totals.refundedTotal, paymentStatus: paymentStatusOf(totals) } });
  await audit(tx, actor, "payment.refunded", "Order", orderId, `${method.name} refund on ${nameOf(o)}`, { amount: r.amount, reason: r.reason });
  await publish(tx, { t: "cash" });
}

export async function refundOrder(actor: Actor, orderId: string, r: RefundInput) {
  return db.$transaction(async (tx) => {
    const o = await openOrder(tx, actor, orderId);
    const done = await tx.refund.findUnique({ where: { idempotencyKey: r.idempotencyKey } });
    if (done) {
      if (done.orderId !== orderId) throw conflict("This refund request was already used for another order.");
      return o;
    }
    if (o.status === "CANCELLED" || !o.placedAt) throw conflict("This order cannot be refunded.");
    await needOrApproval(tx, actor, "payments.refund", "refund");
    await applyRefund(tx, actor, await getSettings(tx), orderId, r);
    await publish(tx, { t: "order", id: orderId, status: o.status });
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  });
}

export async function cancelOrder(actor: Actor, orderId: string, input: { reason: string; stock?: "RESTOCK" | "WASTE" | null; refundMethodId?: string | null }) {
  return db.$transaction(async (tx) => {
    const o = await openOrder(tx, actor, orderId);
    if (o.status === "CANCELLED") return o;
    if (!canMove(o.status, "CANCELLED") || !o.placedAt) throw conflict("This order can no longer be cancelled. Refund it instead.");
    await needOrApproval(tx, actor, "orders.cancel", "cancel an order");
    const s = await getSettings(tx);
    if (o.paidTotal > 0) {
      if (!input.refundMethodId) throw new AppError("This order has been paid. Choose how the money is returned.", 409, "REFUND_NEEDED");
      await needOrApproval(tx, actor, "payments.refund", "refund a cancelled order");
      await applyRefund(tx, actor, s, orderId, { amount: o.paidTotal, methodId: input.refundMethodId, reason: `Cancelled: ${input.reason}`, idempotencyKey: `cancel:${orderId}` });
    }
    const items = await tx.orderItem.findMany({ where: { orderId, voidedAt: null } });
    const cooking = ["PREPARING", "READY", "OUT_FOR_DELIVERY"].includes(o.status);
    for (const item of items) {
      const how = input.stock ?? (cooking || item.preparedAt ? "WASTE" : "RESTOCK");
      await settleUnsold(tx, actor, s, orderId, item, item.quantity, how, `Order cancelled: ${input.reason}`);
    }
    const updated = await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: input.reason } });
    await tx.orderStatusHistory.create({ data: { orderId, fromStatus: o.status, toStatus: "CANCELLED", userId: actor.id, note: input.reason } });
    await audit(tx, actor, "order.cancelled", "Order", orderId, `Order ${nameOf(o)} cancelled`, { reason: input.reason, total: o.total });
    await publish(tx, { t: "order", id: orderId, status: "CANCELLED" });
    return updated;
  });
}

// ───────────── Reading orders ─────────────

export async function visibleWhere(tx: Tx, actor: Actor): Promise<Prisma.OrderWhereInput> {
  if (can(actor, "orders.view_all")) return {};
  const or: Prisma.OrderWhereInput[] = [];
  if (can(actor, "orders.view") || can(actor, "pos.use")) {
    const since = addDays(today(await getSettings(tx)), -1);
    or.push({ status: { in: ["DRAFT", "HELD", ...OPEN_STATUSES] } }, { businessDate: { gte: since } });
  }
  return or.length ? { OR: or } : { id: "" };
}
export async function assertVisible(tx: Tx, actor: Actor, o: { id: string }) {
  if (can(actor, "orders.view_all")) return;
  const seen = await tx.order.count({ where: { AND: [{ id: o.id }, await visibleWhere(tx, actor)] } });
  if (!seen) throw notFound("Order");
}

export type OrderFilters = {
  q?: string; from?: string; to?: string; type?: "DINE_IN" | "TAKEAWAY"; status?: string; payment?: string; page: number; pageSize: number;
};
export async function listOrders(actor: Actor, f: OrderFilters) {
  const q = f.q?.trim();
  const statuses = f.status === "OPEN" ? [...OPEN_STATUSES] : f.status ? [f.status as OrderStatus] : undefined;
  const where: Prisma.OrderWhereInput = {
    AND: [
      await visibleWhere(db, actor),
      { placedAt: { not: null } },
      q ? { OR: [
        { orderNumber: { contains: q, mode: "insensitive" } }, { receiptNumber: { contains: q, mode: "insensitive" } },
        { customerName: { contains: q, mode: "insensitive" } }, { customerPhone: { contains: q } },
      ] } : {},
      f.from || f.to ? { businessDate: { gte: f.from, lte: f.to } } : {},
      f.type ? { type: f.type } : {},
      statuses ? { status: { in: statuses } } : {},
      f.payment ? { paymentStatus: f.payment as Prisma.EnumPaymentStatusFilter["equals"] } : {},
    ],
  };
  const [total, rows] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where, orderBy: { placedAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize,
      select: {
        id: true, orderNumber: true, type: true, source: true, status: true, paymentStatus: true, isPriority: true, customerName: true, customerPhone: true,
        total: true, paidTotal: true, refundedTotal: true, placedAt: true, table: { select: { name: true } }, cashier: { select: { name: true } },
        _count: { select: { items: { where: { voidedAt: null } } } },
      },
    }),
  ]);
  return { total, rows };
}

export async function orderDetail(actor: Actor, id: string) {
  const o = await db.order.findUnique({
    where: { id },
    include: {
      items: { include: { addons: true }, orderBy: { createdAt: "asc" } }, charges: true, table: true, cashier: { select: { name: true } },
      history: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
      payments: { include: { method: true, user: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
      refunds: { include: { method: true, user: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
      receipts: { include: { printedBy: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!o) throw notFound("Order");
  await assertVisible(db, actor, o);
  const activity = can(actor, "orders.view_all")
    ? await db.auditLog.findMany({ where: { entity: "Order", entityId: id }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } })
    : [];
  const seesCost = can(actor, "costs.view");
  const { idempotencyKey: _k, publicToken: _t, costTotal, costComplete, items, ...rest } = o;
  return {
    ...rest, activity, balance: balanceDue(o),
    items: items.map(({ unitCost, ...i }) => ({ ...i, unitCost: seesCost ? unitCost : undefined })),
    cost: seesCost ? { total: costTotal, complete: costComplete } : null,
  };
}

/** Saved carts for the POS, with what is needed to load one back into the cart. */
export const listDrafts = () => db.order.findMany({
  where: { status: { in: ["DRAFT", "HELD"] } }, orderBy: { createdAt: "desc" }, take: 100,
  include: { items: { include: { addons: true } }, charges: true, table: { select: { name: true } }, cashier: { select: { name: true } } },
});

/** What the kitchen needs and nothing more: no prices, payments, phone numbers or addresses. */
export async function kitchenOrders(view: "active" | "done") {
  const s = await getSettings();
  return db.order.findMany({
    where: view === "active"
      ? { status: { in: ["PENDING", "ACCEPTED", "PREPARING", "READY"] } }
      : { status: { in: ["OUT_FOR_DELIVERY", "DELIVERED", "COMPLETED"] }, businessDate: { gte: addDays(today(s), -1) } },
    orderBy: view === "active" ? [{ isPriority: "desc" }, { placedAt: "asc" }] : { placedAt: "desc" },
    take: view === "active" ? 200 : 60,
    select: {
      id: true, orderNumber: true, type: true, source: true, status: true, isPriority: true, notes: true, customerName: true,
      placedAt: true, preparingAt: true, readyAt: true, table: { select: { name: true } },
      items: {
        orderBy: { createdAt: "asc" },
        select: { id: true, productName: true, variantName: true, quantity: true, note: true, round: true, preparedAt: true, voidedAt: true, addons: { select: { name: true } } },
      },
    },
  });
}
