import { isOpenAt } from "@/lib/dates";
import { balanceDue } from "@/lib/pricing";
import type { Settings } from "@/lib/settings-schema";
import { db } from "./db";
import { AppError, notFound } from "./errors";
import { sellableMenu } from "./menu";
import { placeOrder } from "./orders";
import type { OrderInput } from "./schemas";
import { getSettings } from "./settings";

const isTaking = (s: Settings) => s.online.enabled && isOpenAt(s.hours.days, new Date(), s.restaurant.timezone);

/** Everything the public ordering page may know. */
export async function storefront() {
  const s = await getSettings();
  const [menu, tables] = await Promise.all([
    sellableMenu("online"),
    s.online.dineIn ? db.diningTable.findMany({ where: { isActive: true, deletedAt: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const { name, tagline, address, phone, logoId, currency } = s.restaurant;
  const o = s.online;
  return {
    restaurant: { name, tagline, address, phone, logoId, currency }, menu, tables,
    taking: isTaking(s), enabled: o.enabled, closedMessage: o.closedMessage, hours: s.hours.days,
    types: { DINE_IN: o.dineIn, TAKEAWAY: o.takeaway },
    prepMinutes: o.prepMinutes,
    tax: s.tax.enabled ? { name: s.tax.name, rateBps: s.tax.rateBps, inclusive: s.tax.inclusive } : null,
  };
}

export async function placeOnline(input: Pick<OrderInput, "type" | "tableId" | "customerName" | "customerPhone" | "notes" | "items">, idempotencyKey: string) {
  const s = await getSettings();
  if (!isTaking(s)) throw new AppError(s.online.closedMessage || "We are closed right now.", 409, "CLOSED");
  const allowed = { DINE_IN: s.online.dineIn, TAKEAWAY: s.online.takeaway }[input.type];
  if (!allowed) throw new AppError("That order type is not available right now.", 409);
  if (!input.customerName) throw new AppError("Enter your name.");
  if (input.type !== "DINE_IN" && !input.customerPhone) throw new AppError("Enter your phone number.");
  // The internal fields are set here, never taken from the customer.
  const { order } = await placeOrder(null, { ...input, internalNotes: null, isPriority: false, discount: null, charges: [] }, { idempotencyKey: `web:${idempotencyKey}`, online: true });
  return { token: order.publicToken, orderNumber: order.orderNumber };
}

/** Tracking works only with the private link. Order numbers are guessable, so they are never enough. */
export async function trackOrder(token: string) {
  const o = await db.order.findUnique({
    where: { publicToken: token },
    select: {
      orderNumber: true, type: true, status: true, placedAt: true, estimatedReadyAt: true, cancelReason: true, subtotal: true, discountAmount: true, chargesTotal: true,
      taxAmount: true, taxName: true, taxInclusive: true, deliveryFee: true, total: true, paidTotal: true, table: { select: { name: true } },
      items: { where: { voidedAt: null }, select: { id: true, productName: true, variantName: true, quantity: true, lineTotal: true, note: true, addons: { select: { name: true } } } },
    },
  });
  if (!o?.orderNumber) throw notFound("Order");
  const { cancelReason: _internal, ...rest } = o;
  return { ...rest, balance: balanceDue(o) };
}
