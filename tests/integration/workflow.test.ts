import { randomUUID as key } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApproval, hashPassword, login, toActor, type Actor } from "@/server/auth";
import { db } from "@/server/db";
import { adjustStock, createItem } from "@/server/inventory";
import { placeOnline, trackOrder } from "@/server/online";
import { addItems, billTable, cancelOrder, orderDetail, placeOrder, refundOrder, saveDraft, setStatus, takePayment, voidItem } from "@/server/orders";
import { receiptData } from "@/server/receipts";
import { dashboard } from "@/server/dashboard";
import { addExpense, voidExpense } from "@/server/expenses";
import { orderInput } from "@/server/schemas";
import { getSettings, today } from "@/server/settings";
import { setupData } from "../../prisma/setup-data";

const PASSWORD = "integration-test-only";
/** Needs TEST_DATABASE_URL. Without it every test here is reported as skipped. */
describe.skipIf(!process.env.TEST_DATABASE_URL)("restaurant workflow on PostgreSQL", () => {
  const who = {} as Record<"owner" | "manager" | "cashier" | "kitchen", Actor>, v = new Map<string, string>(), method = new Map<string, string>(), stock = new Map<string, string>();
  const input = (x: object) => orderInput.parse({ type: "TAKEAWAY", ...x });
  const line = (name: string, quantity = 1) => ({ variantId: v.get(name)!, quantity });
  const place = async (x: object, k = key()) => (await placeOrder(who.cashier, input(x), { idempotencyKey: k })).order;
  const pay = (id: string, amount: number, m = "cash", k = key()) => takePayment(who.cashier, id, [{ methodId: method.get(m)!, amount, tendered: null, reference: null }], k);
  const level = async (name: string) => Number((await db.inventoryItem.findUniqueOrThrow({ where: { id: stock.get(name)! } })).quantity);
  const table = async (n: number) => (await db.diningTable.findUniqueOrThrow({ where: { name: `T${n}` } })).id;
  const cook = async (id: string) => { for (const s of ["ACCEPTED", "PREPARING", "READY"] as const) await setStatus(who.kitchen, id, s); };

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    await setupData();
    await setupData();
    const passwordHash = await hashPassword(PASSWORD);
    for (const [name, roleKey] of [["owner", "SUPER_ADMIN"], ["manager", "MANAGER"], ["cashier", "CASHIER"], ["kitchen", "KITCHEN"]] as const)
      who[name] = toActor(await db.user.create({ data: { name, username: name, passwordHash, role: { connect: { key: roleKey } } }, include: { role: { include: { permissions: true } } } }));
    for (const x of await db.productVariant.findMany({ include: { product: true } })) v.set(x.name === "Regular" ? x.product.name : `${x.product.name}/${x.name}`, x.id);
    for (const m of await db.paymentMethod.findMany()) method.set(m.key, m.id);
    for (const [name, cost] of [["Chicken", 60_000], ["Bun", 2_500]] as const) stock.set(name, (await createItem(who.manager, { name, unit: "kg", type: "RAW", sku: null, minLevel: 1, openingQty: 100, openingCost: cost })).id);
    await db.recipeItem.createMany({ data: [{ variantId: v.get("Zinger Burger")!, inventoryItemId: stock.get("Chicken")!, quantity: 0.2 }, { variantId: v.get("Zinger Burger")!, inventoryItemId: stock.get("Bun")!, quantity: 1 }] });
  });
  afterAll(() => db.$disconnect());

  it("seeds once, with no sales", async () => { expect(await db.product.count()).toBe(14); expect(await db.diningTable.count()).toBe(10); });
  it("signs in with the right password only", async () => { await expect(login("cashier", "wrong-password")).rejects.toMatchObject({ code: "BAD_LOGIN" }); expect(await login("CASHIER", PASSWORD)).toBeTruthy(); });

  it("creates one order however many times it is sent", async () => {
    const k = key(), x = { items: [line("Full Broast"), line("Cold Drink/Large", 2)] };
    const done = await Promise.all([place(x, k), place(x, k), place(x, k)]);
    expect(new Set(done.map((o) => o.id)).size).toBe(1);
    expect(done[0].total).toBe(220_000 + 50_000);
    expect(await db.order.count({ where: { idempotencyKey: k } })).toBe(1);
  });
  it("gives orders placed at the same moment different numbers", async () => { const o = await Promise.all(Array.from({ length: 8 }, () => place({ items: [line("Bun")] }))); expect(new Set(o.map((x) => x.orderNumber)).size).toBe(8); expect(new Set(o.map((x) => x.receiptNumber)).size).toBe(8); });

  it("runs a dine-in order from table to completion, deducting stock once", async () => {
    const [chicken, bun] = [await level("Chicken"), await level("Bun")];
    const o = await place({ type: "DINE_IN", tableId: await table(1), items: [line("Zinger Burger", 2)] });
    await expect(place({ type: "DINE_IN", tableId: await table(1), items: [line("Bun")] })).rejects.toMatchObject({ code: "TABLE_BUSY" });
    await cook(o.id);
    const k = key();
    await addItems(who.cashier, o.id, input({ items: [line("Zinger Burger")] }).items, k);
    await addItems(who.cashier, o.id, input({ items: [line("Zinger Burger")] }).items, k);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("PENDING");
    await cook(o.id);
    await expect(setStatus(who.cashier, o.id, "COMPLETED")).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    const p = key();
    await pay(o.id, 100_000, "cash", p); await pay(o.id, 100_000, "cash", p);
    expect((await orderDetail(who.manager, o.id)).balance).toBe(50_000);
    await expect(pay(o.id, 50_100)).rejects.toMatchObject({ status: 409 });
    await pay(o.id, 50_000, "card");
    expect(await level("Chicken")).toBeCloseTo(chicken);
    await setStatus(who.cashier, o.id, "COMPLETED"); await setStatus(who.cashier, o.id, "COMPLETED");
    expect(await level("Chicken")).toBeCloseTo(chicken - 0.6); expect(await level("Bun")).toBeCloseTo(bun - 3);
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ paymentStatus: "PAID", costComplete: true, costTotal: 3 * (12_000 + 2_500), saleDate: today(await getSettings()) });
  });

  it("keeps a table open, adds to it, then bills everything on one slip", async () => {
    const t = await table(3), o = await place({ type: "DINE_IN", tableId: t, items: [line("Zinger Burger", 2)] });
    await cook(o.id);
    await addItems(who.cashier, o.id, input({ items: [line("Zinger Burger"), line("Bun")] }).items, key());
    const ticket = await receiptData(who.cashier, o.id, "kitchen", { latestOnly: true });
    expect(ticket).toMatchObject({ added: true }); expect(ticket.items.map((i) => [i.name, i.quantity])).toEqual([["Zinger Burger", 1], ["Bun", 1]]);
    const total = 155_000, cash = (amount: number) => [{ methodId: method.get("cash")!, amount, tendered: 200_000, reference: null }];
    const open = await receiptData(who.cashier, o.id, "customer");
    expect(open.items.map((i) => [i.name, i.quantity])).toEqual([["Zinger Burger", 3], ["Bun", 1]]); expect(open.bill).toMatchObject({ total, balance: total });
    await expect(billTable(who.cashier, o.id, { payments: cash(100_000), expectedTotal: 100_000, idempotencyKey: key() })).rejects.toMatchObject({ status: 409 });
    await expect(billTable(who.cashier, o.id, { payments: cash(100_000), expectedTotal: total, idempotencyKey: key() })).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    expect(await db.payment.count({ where: { orderId: o.id } })).toBe(0);
    const before = await level("Bun"), k = key(), bill = (idempotencyKey: string) => billTable(who.cashier, o.id, { payments: cash(total), expectedTotal: total, idempotencyKey });
    await bill(k); await bill(k);
    await expect(bill(key())).rejects.toMatchObject({ status: 409 });
    expect(await db.payment.count({ where: { orderId: o.id } })).toBe(1);
    expect(await level("Bun")).toBeCloseTo(before - 3);
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ status: "COMPLETED", paymentStatus: "PAID", total });
    expect((await receiptData(who.cashier, o.id, "customer")).bill).toMatchObject({ balance: 0, paid: total });
    expect(await place({ type: "DINE_IN", tableId: t, items: [line("Bun")] })).toMatchObject({ status: "PENDING" });
    const away = await place({ items: [line("Bun")] });
    await expect(billTable(who.cashier, away.id, { payments: cash(5_000), expectedTotal: 5_000, idempotencyKey: key() })).rejects.toMatchObject({ status: 400 });
  });
  it("takes an item off the bill across rounds, unstarted food first", async () => {
    const o = await place({ type: "DINE_IN", tableId: await table(4), items: [line("Zinger Burger"), line("Coleslaw")] });
    await cook(o.id);
    await addItems(who.cashier, o.id, input({ items: [line("Zinger Burger", 2)] }).items, key());
    const [a, b] = await db.orderItem.findMany({ where: { orderId: o.id, productName: "Zinger Burger" }, orderBy: { round: "asc" } });
    const cut = (who_: Actor, quantity: number, expectedQuantity: number, ids = [a.id, b.id]) => voidItem(who_, o.id, ids[0], { quantity, expectedQuantity, reason: "Customer asked to remove it", alsoItemIds: ids.slice(1) });
    const waste = () => db.stockMovement.count({ where: { orderId: o.id, type: "WASTAGE" } });
    await cut(who.cashier, 1, 3);
    await expect(cut(who.cashier, 1, 3)).rejects.toMatchObject({ status: 409 });
    expect(await waste()).toBe(0);
    await expect(cut(who.cashier, 2, 2)).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    expect((await receiptData(who.cashier, o.id, "customer")).items.map((i) => [i.name, i.quantity])).toEqual([["Zinger Burger", 2], ["Coleslaw", 1]]);
    const { token } = await createApproval(who.cashier, "manager", PASSWORD, "orders.void_item");
    await cut({ ...who.cashier, approvalTokens: [token] }, 2, 2);
    expect(await waste()).toBe(2);
    const slip = await receiptData(who.cashier, o.id, "customer");
    expect(slip.items.map((i) => i.name)).toEqual(["Coleslaw"]); expect(slip.bill!.total).toBe(20_000);
    const last = await db.orderItem.findFirstOrThrow({ where: { orderId: o.id, voidedAt: null } });
    await expect(cut(who.manager, 1, 1, [last.id])).rejects.toMatchObject({ status: 400 });
  });
  it("refuses new deliveries but can finish one taken before they were removed", async () => {
    expect(orderInput.safeParse({ type: "DELIVERY", items: [line("Bun")] }).success).toBe(false);
    const o = await place({ items: [line("Half Broast")] });
    await db.order.update({ where: { id: o.id }, data: { type: "DELIVERY", deliveryFee: 10_000, total: o.total + 10_000, status: "OUT_FOR_DELIVERY" } });
    await pay(o.id, o.total + 10_000);
    await setStatus(who.cashier, o.id, "COMPLETED");
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ status: "COMPLETED", total: 120_000, paymentStatus: "PAID" });
  });

  it("needs a manager's one-time approval to refund, and never refunds twice", async () => {
    const o = await place({ items: [line("Beef Burger")] });
    await pay(o.id, o.total); await cook(o.id); await setStatus(who.cashier, o.id, "COMPLETED");
    const r = { amount: 20_000, methodId: method.get("cash")!, reason: "Wrong item", idempotencyKey: key() };
    await expect(refundOrder(who.cashier, o.id, r)).rejects.toMatchObject({ code: "APPROVAL_REQUIRED", permission: "payments.refund" });
    const { token } = await createApproval(who.cashier, "manager", PASSWORD, "payments.refund"), approved = { ...who.cashier, approvalTokens: [token] };
    await refundOrder(approved, o.id, r); await refundOrder(approved, o.id, r);
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ refundedTotal: 20_000, paymentStatus: "PARTIALLY_REFUNDED" });
    await expect(refundOrder(approved, o.id, { ...r, idempotencyKey: key() })).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    await expect(refundOrder(who.manager, o.id, { ...r, amount: 25_100, idempotencyKey: key() })).rejects.toMatchObject({ status: 409 });
  });
  it("cancels with a refund and leaves stock right", async () => {
    const before = await level("Bun"), o = await place({ items: [line("Zinger Burger")] });
    await pay(o.id, o.total);
    await expect(cancelOrder(who.manager, o.id, { reason: "Customer left" })).rejects.toMatchObject({ code: "REFUND_NEEDED" });
    await cancelOrder(who.manager, o.id, { reason: "Customer left", refundMethodId: method.get("card")! });
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ status: "CANCELLED", paidTotal: 0, refundedTotal: 0 });
    expect(await level("Bun")).toBeCloseTo(before);
  });
  it("records food made and then removed as waste", async () => {
    const before = await level("Bun"), o = await place({ items: [line("Zinger Burger", 2)] });
    await cook(o.id);
    const [item] = await db.orderItem.findMany({ where: { orderId: o.id } }), x = { quantity: 1, expectedQuantity: 2, reason: "Dropped" };
    await expect(voidItem(who.cashier, o.id, item.id, x)).rejects.toMatchObject({ code: "APPROVAL_REQUIRED" });
    await voidItem(who.manager, o.id, item.id, x);
    await expect(voidItem(who.manager, o.id, item.id, x)).rejects.toMatchObject({ status: 409 });
    expect(await level("Bun")).toBeCloseTo(before - 1);
    expect(await db.stockMovement.count({ where: { orderId: o.id, type: "WASTAGE" } })).toBe(2);
  });
  it("limits a cashier's discount", async () => {
    const d = (value: number) => place({ items: [line("Full Broast")], discount: { type: "PERCENT", value, reason: "Regular" } });
    expect((await d(1000)).total).toBe(198_000);
    await expect(d(1001)).rejects.toMatchObject({ code: "APPROVAL_REQUIRED", permission: "orders.discount_any" });
  });
  it("allows exactly the limit even when the amount rounds up", async () => {
    await db.productVariant.update({ where: { id: v.get("Bun")! }, data: { price: 5_500 } });
    const o = await place({ items: [line("Bun")], discount: { type: "PERCENT", value: 1000, reason: "Regular" } });
    expect(o.discountAmount).toBe(600);
    await db.productVariant.update({ where: { id: v.get("Bun")! }, data: { price: 5_000 } });
  });
  it("survives two people acting at the same moment", async () => {
    const wins = async (jobs: Promise<unknown>[]) => (await Promise.allSettled(jobs)).filter((r) => r.status === "fulfilled").length;
    const t = await table(5), dine = () => place({ type: "DINE_IN", tableId: t, items: [line("Zinger Burger")] });
    expect(await wins([dine(), dine(), dine()])).toBe(1);
    const o = await db.order.findFirstOrThrow({ where: { tableId: t } });
    expect(await wins([pay(o.id, o.total), pay(o.id, o.total), pay(o.id, o.total, "card")])).toBe(1);
    await cook(o.id);
    const before = await level("Bun");
    await Promise.all([setStatus(who.cashier, o.id, "COMPLETED"), setStatus(who.manager, o.id, "COMPLETED")]);
    expect(await level("Bun")).toBeCloseTo(before - 1);
    const back = () => refundOrder(who.manager, o.id, { amount: o.total, methodId: method.get("card")!, reason: "Complaint", idempotencyKey: key() });
    expect(await wins([back(), back()])).toBe(1);
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ paidTotal: o.total, refundedTotal: o.total, paymentStatus: "REFUNDED" });
  });
  it("returns ingredients when an order is cancelled before cooking, with stock taken on placing", async () => {
    const set = (deductOn: string) => db.setting.upsert({ where: { key: "inventory" }, create: { key: "inventory", value: { deductOn } }, update: { value: { deductOn } } });
    await set("PLACED");
    const before = await level("Bun"), o = await place({ items: [line("Zinger Burger", 3)] });
    expect(await level("Bun")).toBeCloseTo(before - 3);
    await cancelOrder(who.manager, o.id, { reason: "Changed mind" }); await cancelOrder(who.manager, o.id, { reason: "Changed mind" });
    expect(await level("Bun")).toBeCloseTo(before);
    await set("COMPLETED");
  });
  it("resumes a held order without a duplicate", async () => {
    const h = await saveDraft(who.cashier, { ...input({ items: [line("Bun")] }), status: "HELD", heldLabel: "Blue shirt" });
    expect(h.orderNumber).toBeNull();
    await placeOrder(who.cashier, input({ items: [line("Bun", 2)] }), { idempotencyKey: key(), draftId: h.id });
    expect(await db.order.findUnique({ where: { id: h.id } })).toBeNull();
  });

  it("keeps internal details off customer receipts", async () => {
    const o = await place({ items: [line("Zinger Burger")], internalNotes: "SECRET-NOTE" });
    const customer = JSON.stringify(await receiptData(who.cashier, o.id, "customer")), admin = await receiptData(who.manager, o.id, "admin");
    for (const word of ["SECRET-NOTE", "cost", "profit", "cashier", "internalNotes"]) expect(customer).not.toContain(word);
    expect(admin.internal).toMatchObject({ internalNotes: "SECRET-NOTE", profit: { cost: 14_500 } });
    await expect(receiptData(who.cashier, o.id, "admin")).rejects.toMatchObject({ status: 403 });
  });
  it("takes online orders at menu prices and tracks them by private link", async () => {
    await db.setting.upsert({ where: { key: "hours" }, create: { key: "hours", value: { days: Array.from({ length: 7 }, () => ({ closed: false, open: "00:00", close: "00:00" })) } }, update: {} });
    const i = input({ customerName: "Web", customerPhone: "03007654321", items: [line("Zinger Burger")] }), k = key(), [a, b] = [await placeOnline(i, k), await placeOnline(i, k)];
    expect(a).toEqual(b);
    const seen = await trackOrder(a.token);
    expect(seen).toMatchObject({ total: 50_000, status: "PENDING" }); expect(JSON.stringify(seen)).not.toMatch(/cost|cancelReason|internal/i);
    await expect(trackOrder(a.orderNumber!)).rejects.toMatchObject({ status: 404 });
  });

  it("adds bought stock once and averages its cost", async () => {
    const id = stock.get("Chicken")!, before = await db.inventoryItem.findUniqueOrThrow({ where: { id } }), q = Number(before.quantity), avg = Number(before.avgCost);
    const x = { mode: "ADD" as const, quantity: 10, reason: "Bought", unitCost: 70_000, idempotencyKey: key() };
    await adjustStock(who.manager, id, x); await adjustStock(who.manager, id, x);
    const after = await db.inventoryItem.findUniqueOrThrow({ where: { id } });
    expect(Number(after.quantity)).toBeCloseTo(q + 10); expect(Number(after.avgCost)).toBeCloseTo((q * avg + 700_000) / (q + 10), 2);
    await adjustStock(who.manager, id, { mode: "ADD", quantity: 1, reason: "Found", idempotencyKey: key() });
    expect(Number((await db.inventoryItem.findUniqueOrThrow({ where: { id } })).avgCost)).toBeCloseTo(Number(after.avgCost), 2);
  });
  it("keeps payments and the audit trail unchangeable", async () => { await expect(db.payment.updateMany({ data: { amount: 1 } })).rejects.toBeTruthy(); await expect(db.auditLog.deleteMany()).rejects.toBeTruthy(); });
  it("shows sales, cash and expenses on the dashboard", async () => {
    const d = today(await getSettings()), category = await db.expenseCategory.findFirstOrThrow();
    const spend = (amount: number) => addExpense(who.manager, { categoryId: category.id, amount, date: d, description: null, methodId: method.get("cash")!, idempotencyKey: key() });
    await spend(5_000); await voidExpense(who.manager, (await spend(9_000)).id, "Typed twice");
    const sold = await db.order.aggregate({ where: { saleDate: d }, _sum: { total: true }, _count: true }), cash = { method: { kind: "CASH" as const } };
    const paid = await db.payment.aggregate({ where: cash, _sum: { amount: true } }), back = await db.refund.aggregate({ where: cash, _sum: { amount: true } });
    const seen = await dashboard(who.owner);
    expect(seen).toMatchObject({ orders: sold._count, sales: sold._sum.total, expenses: 5_000, cash: paid._sum.amount! - (back._sum.amount ?? 0) });
    expect(seen.trend.at(-1)).toMatchObject({ date: d, total: sold._sum.total });
    expect(seen.profit).not.toBeNull(); expect((await dashboard(who.cashier)).profit).toBeNull();
  });
});
