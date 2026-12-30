import { describe, expect, it } from "vitest";
import { balanceDue, calculateBill, discountShareBps, paymentStatusOf, weightedAverageCost } from "@/lib/pricing";

const lines = [{ unitPrice: 50_000, addonsPrice: 5_000, quantity: 2 }, { unitPrice: 20_000, quantity: 1 }];

describe("bill totals", () => {
  it("adds items and extras", () => expect(calculateBill({ lines })).toEqual({ subtotal: 130_000, discountAmount: 0, chargesTotal: 0, taxAmount: 0, deliveryFee: 0, total: 130_000 }));
  it("applies a percentage discount to items only", () => {
    const b = calculateBill({ lines, discount: { type: "PERCENT", value: 1000 }, charges: [{ amount: 5_000 }], deliveryFee: 10_000 });
    expect(b.discountAmount).toBe(13_000);
    expect(b.total).toBe(130_000 - 13_000 + 5_000 + 10_000);
  });
  it("never discounts below zero", () => expect(calculateBill({ lines, discount: { type: "FIXED", value: 999_999 } })).toMatchObject({ discountAmount: 130_000, total: 0 }));
  it("ignores negative discounts and delivery fees", () => expect(calculateBill({ lines, discount: { type: "FIXED", value: -500 }, deliveryFee: -500 }).total).toBe(130_000));
  it("adds exclusive tax after the discount", () => {
    const b = calculateBill({ lines, discount: { type: "FIXED", value: 30_000 }, tax: { rateBps: 1600, inclusive: false, onDelivery: false }, deliveryFee: 10_000 });
    expect(b.taxAmount).toBe(16_000);
    expect(b.total).toBe(126_000);
  });
  it("shows inclusive tax without adding it", () => {
    const b = calculateBill({ lines: [{ unitPrice: 116_000, quantity: 1 }], tax: { rateBps: 1600, inclusive: true, onDelivery: false } });
    expect(b).toMatchObject({ taxAmount: 16_000, total: 116_000 });
  });
  it("taxes delivery only when told to", () => expect(calculateBill({ lines, deliveryFee: 10_000, tax: { rateBps: 1000, inclusive: false, onDelivery: true } }).taxAmount).toBe(14_000));
  it("rounds percentages to whole rupees", () => expect(calculateBill({ lines: [{ unitPrice: 5_500, quantity: 1 }], discount: { type: "PERCENT", value: 333 } }).discountAmount % 100).toBe(0));
  it("measures a discount as a share", () => { expect(discountShareBps(100_000, 10_000)).toBe(1000); expect(discountShareBps(0, 0)).toBe(0); });
});

describe("payment status", () => {
  it.each([[0, 0, "UNPAID"], [400, 0, "PARTIAL"], [1000, 0, "PAID"], [1000, 300, "PARTIALLY_REFUNDED"], [1000, 1000, "REFUNDED"]] as const)("paid %i, refunded %i is %s", (paidTotal, refundedTotal, s) =>
    expect(paymentStatusOf({ total: 1000, paidTotal, refundedTotal })).toBe(s));
  it("owes nothing on cancelled orders", () => { expect(balanceDue({ total: 1000, paidTotal: 0, status: "CANCELLED" })).toBe(0); expect(balanceDue({ total: 1000, paidTotal: 400, status: "READY" })).toBe(600); });
});


describe("average cost", () => {
  it("weights by quantity", () => expect(weightedAverageCost(10, 100, 10, 200)).toBe(150));
  it("takes the new cost when stock had run out", () => { expect(weightedAverageCost(0, 100, 5, 200)).toBe(200); expect(weightedAverageCost(-3, 100, 5, 200)).toBe(200); });
  it("is unchanged when nothing arrives", () => expect(weightedAverageCost(10, 100, 0, 999)).toBe(100));
});
