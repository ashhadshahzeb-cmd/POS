import { roundRupee } from "./money";

/**
 * Bill maths. The POS screen uses it for the live preview and the server uses it as
 * the authority, so the cashier always sees the total that will be saved.
 */
export type PriceLine = { unitPrice: number; addonsPrice?: number; quantity: number };
export type Discount = { type: "PERCENT" | "FIXED"; value: number } | null;
export type TaxRule = { rateBps: number; inclusive: boolean; /** Only on orders from when delivery was offered. */ onDelivery?: boolean };

export type BillInput = {
  lines: PriceLine[];
  discount?: Discount;
  charges?: { amount: number }[];
  tax?: TaxRule | null;
  deliveryFee?: number;
};

export type Bill = {
  subtotal: number;
  discountAmount: number;
  chargesTotal: number;
  taxAmount: number;
  deliveryFee: number;
  total: number;
};

export const lineTotal = (l: PriceLine) => (l.unitPrice + (l.addonsPrice ?? 0)) * l.quantity;

/**
 * Percent discounts hold the percentage in basis points (10% = 1000), fixed ones hold paisa.
 * Discount applies to items only. Tax applies to items less discount plus extra charges,
 * and to the delivery fee only when the tax rule says so.
 */
export function calculateBill(input: BillInput): Bill {
  const subtotal = input.lines.reduce((s, l) => s + lineTotal(l), 0);
  const d = input.discount;
  const rawDiscount = !d ? 0 : d.type === "PERCENT" ? roundRupee((subtotal * Math.min(d.value, 10_000)) / 10_000) : d.value;
  const discountAmount = Math.min(Math.max(0, rawDiscount), subtotal);
  const chargesTotal = (input.charges ?? []).reduce((s, c) => s + c.amount, 0);
  const deliveryFee = Math.max(0, input.deliveryFee ?? 0);
  const net = subtotal - discountAmount + chargesTotal;
  const rate = input.tax?.rateBps ?? 0;
  const taxable = net + (input.tax?.onDelivery ? deliveryFee : 0);
  const taxAmount = rate <= 0 ? 0 : roundRupee(input.tax!.inclusive ? (taxable * rate) / (10_000 + rate) : (taxable * rate) / 10_000);
  const total = net + deliveryFee + (input.tax?.inclusive ? 0 : taxAmount);
  return { subtotal, discountAmount, chargesTotal, taxAmount, deliveryFee, total };
}

/** The discount as a share of the subtotal, in basis points. Used to enforce a role's limit. */
export const discountShareBps = (subtotal: number, discountAmount: number) =>
  subtotal > 0 ? Math.round((discountAmount * 10_000) / subtotal) : 0;

export type PayState = "UNPAID" | "PARTIAL" | "PAID" | "PARTIALLY_REFUNDED" | "REFUNDED";

export function paymentStatusOf(o: { total: number; paidTotal: number; refundedTotal: number }): PayState {
  if (o.refundedTotal > 0) return o.refundedTotal >= o.paidTotal ? "REFUNDED" : "PARTIALLY_REFUNDED";
  if (o.paidTotal >= o.total) return "PAID";
  return o.paidTotal > 0 ? "PARTIAL" : "UNPAID";
}

export const balanceDue = (o: { total: number; paidTotal: number; status: string }) =>
  o.status === "CANCELLED" ? 0 : Math.max(0, o.total - o.paidTotal);

/** Moving-average cost after receiving goods. Stock at or below zero takes the new cost outright. */
export function weightedAverageCost(qty: number, avg: number, addQty: number, addCost: number) {
  if (addQty <= 0) return avg;
  if (qty <= 0) return addCost;
  return (qty * avg + addQty * addCost) / (qty + addQty);
}
