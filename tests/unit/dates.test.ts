import { describe, expect, it } from "vitest";
import { addDays, businessDateOf, daysBetween, isOpenAt } from "@/lib/dates";
import { profitOf } from "@/lib/profit";

const TZ = "Asia/Karachi"; // UTC+5
describe("trading day", () => {
  it("counts sales after midnight for the evening before", () => {
    expect(businessDateOf(new Date("2026-12-29T20:30:00Z"), TZ, 5)).toBe("2026-12-29"); // 1:30 am on the 30th
    expect(businessDateOf(new Date("2026-12-29T23:59:00Z"), TZ, 5)).toBe("2026-12-29"); // 4:59 am
    expect(businessDateOf(new Date("2026-12-30T00:00:00Z"), TZ, 5)).toBe("2026-12-30"); // 5:00 am
  });
  it("crosses years", () => { expect(addDays("2026-12-31", 1)).toBe("2027-01-01"); expect(businessDateOf(new Date("2026-12-31T20:00:00Z"), TZ, 5)).toBe("2026-12-31"); });
  it("counts days", () => expect(daysBetween("2026-02-27", "2026-03-01")).toBe(2));
});
describe("opening hours", () => {
  const late = Array.from({ length: 7 }, () => ({ closed: false, open: "11:00", close: "02:00" }));
  it("stays open past midnight", () => {
    expect(isOpenAt(late, new Date("2026-12-29T20:59:00Z"), TZ)).toBe(true); // 1:59 am
    expect(isOpenAt(late, new Date("2026-12-29T21:00:00Z"), TZ)).toBe(false); // 2:00 am
    expect(isOpenAt(late, new Date("2026-12-29T06:00:00Z"), TZ)).toBe(true); // 11:00 am
  });
  it("respects a closed day but finishes the night before", () => {
    const days = late.map((d, i) => ({ ...d, closed: i === 3 })); // Wednesday, 30 December 2026
    expect(isOpenAt(days, new Date("2026-12-30T10:00:00Z"), TZ)).toBe(false);
    expect(isOpenAt(days, new Date("2026-12-29T20:00:00Z"), TZ)).toBe(true);
  });
});
describe("profit", () => {
  it("takes tax, refunds and every cost off sales", () =>
    expect(profitOf({ salesTotal: 116_000, tax: 16_000, refunds: 11_600, refundedTax: 1_600, cogs: 40_000, wastage: 2_000, expenses: 20_000 })).toEqual({ revenue: 90_000, grossProfit: 50_000, netProfit: 28_000 }));
  it("can be a loss", () => expect(profitOf({ salesTotal: 1000, tax: 0, refunds: 0, refundedTax: 0, cogs: 900, wastage: 0, expenses: 500 }).netProfit).toBe(-400));
});
