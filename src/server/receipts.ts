import { mergeLines } from "@/lib/bill";
import { balanceDue } from "@/lib/pricing";
import { can, need, type Actor } from "./auth";
import { db, plain } from "./db";
import { AppError, notFound } from "./errors";
import { assertVisible } from "./orders";
import { getSettings } from "./settings";

export type ReceiptKind = "customer" | "admin" | "kitchen";

/**
 * Builds each receipt from its own list of fields. The customer version is assembled without
 * costs, staff notes or profit, so there is nothing internal in it to leak.
 */
export async function receiptData(actor: Actor, orderId: string, kind: ReceiptKind, opts: { latestOnly?: boolean } = {}) {
  if (kind === "kitchen") { if (!can(actor, "kitchen.view") && !can(actor, "pos.use")) need(actor, "kitchen.view"); }
  else need(actor, kind === "admin" ? "receipts.admin" : "receipts.customer");
  const [s, o] = await Promise.all([
    getSettings(),
    db.order.findUnique({
      where: { id: orderId },
      include: {
        items: { where: { voidedAt: null }, include: { addons: true }, orderBy: { createdAt: "asc" } }, charges: true, table: true,
        cashier: { select: { name: true } }, payments: { include: { method: true }, orderBy: { createdAt: "asc" } },
        refunds: { include: { method: true } },
      },
    }),
  ]);
  if (!o) throw notFound("Order");
  if (!o.placedAt) throw new AppError("Place the order before printing a receipt.");
  if (kind !== "kitchen") await assertVisible(db, actor, o);
  // Items added or money taken since the last print make this a new slip, not a copy of the old one.
  const changes = [...o.items, ...(kind === "kitchen" ? [] : [...o.payments, ...o.refunds])].map((x) => x.createdAt.getTime());
  if (kind !== "kitchen") {
    const removed = await db.orderItem.aggregate({ where: { orderId }, _max: { voidedAt: true } });
    changes.push(removed._max.voidedAt?.getTime() ?? 0);
  }
  const since = new Date(Math.max(o.placedAt.getTime(), kind === "kitchen" ? 0 : o.completedAt?.getTime() ?? 0, ...changes));
  const prints = await db.receipt.count({ where: { orderId, kind: kind.toUpperCase() as "CUSTOMER", createdAt: { gte: since } } });
  const round = Math.max(1, ...o.items.map((i) => i.round)), added = kind === "kitchen" && !!opts.latestOnly && round > 1;
  const all = o.items.filter((i) => !added || i.round === round).map((i) => ({
    id: i.id, name: i.productName, variant: i.variantName, addons: i.addons.map((a) => a.name), quantity: i.quantity, note: i.note, unitPrice: i.unitPrice + i.addonsPrice, lineTotal: i.lineTotal,
  }));
  const lines = kind === "kitchen" ? all : mergeLines(all);

  const base = {
    kind, added, reprint: prints > 0, orderNumber: o.orderNumber!, type: o.type, status: s.statuses[o.status], placedAt: o.placedAt,
    table: o.table?.name ?? null, customerName: o.customerName, notes: o.notes,
    restaurant: { name: s.restaurant.name, address: s.restaurant.address, phone: s.restaurant.phone, currency: s.restaurant.currency, logoId: s.receipt.showLogo ? s.restaurant.logoId : null },
    layout: { size: s.receipt.size, marginMm: s.receipt.marginMm, fontScale: s.receipt.fontScale },
    items: lines.map(({ unitPrice: _u, lineTotal: _l, ...i }) => i),
  };
  if (kind === "kitchen") return plain({ ...base, isPriority: o.isPriority, bill: null, internal: null });

  const bill = {
    receiptNumber: o.receiptNumber!, taxRegistration: s.tax.registration || null,
    header: s.receipt.header, footer: kind === "admin" ? s.receipt.adminFooter : s.receipt.footer,
    customerPhone: o.customerPhone, address: [o.deliveryAddress, o.deliveryArea].filter(Boolean).join(", ") || null,
    lines: lines.map((i) => ({ id: i.id, unitPrice: i.unitPrice, lineTotal: i.lineTotal })),
    subtotal: o.subtotal, discount: o.discountAmount, charges: o.charges.map((c) => ({ label: c.label, amount: c.amount })),
    tax: o.taxAmount, taxName: o.taxName, taxInclusive: o.taxInclusive, deliveryFee: o.deliveryFee, total: o.total,
    payments: o.payments.map((p) => ({ method: p.method.name, amount: p.amount, tendered: p.tendered, change: p.changeGiven })),
    paid: o.paidTotal, refunded: o.refundedTotal, balance: balanceDue(o),
  };
  if (kind === "customer") return plain({ ...base, bill, internal: null });

  const profit = can(actor, "costs.view") ? { cost: o.costTotal, complete: o.costComplete, profit: o.total - o.taxAmount - o.refundedTotal - o.costTotal } : null;
  return plain({
    ...base, bill,
    internal: {
      orderId: o.id, cashier: o.cashier?.name ?? (o.source === "ONLINE" ? "Online order" : null), paymentStatus: o.paymentStatus, internalNotes: o.internalNotes,
      discountReason: o.discountReason, cancelReason: o.cancelReason,
      references: o.payments.filter((p) => p.reference).map((p) => `${p.method.name}: ${p.reference}`),
      received: o.payments.reduce((n, p) => n + p.amount, 0), refunds: o.refunds.map((r) => ({ method: r.method.name, amount: r.amount, reason: r.reason })), profit,
    },
  });
}
export type ReceiptView = Awaited<ReturnType<typeof receiptData>>;

export const logPrint = (actor: Actor, orderId: string, kinds: ReceiptKind[], size: string) =>
  db.receipt.createMany({ data: kinds.map((k) => ({ orderId, kind: k.toUpperCase() as "CUSTOMER", size, printedById: actor.id })) });
