import { describe, expect, it } from "vitest";
import { canMove, kitchenNext, stockShouldBeDeducted, type OrderStatus } from "@/lib/workflow";

const walk = (path: OrderStatus[]) => path.every((s, i) => i === 0 || canMove(path[i - 1], s));
describe("order steps", () => {
  it("follows the normal paths", () => {
    expect(walk(["PENDING", "ACCEPTED", "PREPARING", "READY", "COMPLETED"])).toBe(true);
  });
  it("starts no deliveries, but can close ones from before delivery was removed", () => { expect(canMove("READY", "OUT_FOR_DELIVERY")).toBe(false); for (const s of ["READY", "OUT_FOR_DELIVERY", "DELIVERED"] as const) expect(canMove(s, "COMPLETED")).toBe(true); });
  it("never reopens or cancels a finished order", () => {
    for (const to of ["PENDING", "READY", "CANCELLED"] as const) { expect(canMove("COMPLETED", to)).toBe(false); expect(canMove("CANCELLED", to)).toBe(false); }
    expect(canMove("DELIVERED", "CANCELLED")).toBe(false);
  });
  it("cannot be completed before it is ready", () => expect(canMove("PREPARING", "COMPLETED")).toBe(false));
  it("gives the kitchen one next step", () => expect((["PENDING", "ACCEPTED", "PREPARING", "READY"] as const).map(kitchenNext)).toEqual(["ACCEPTED", "PREPARING", "READY", null]));
});
describe("when stock is taken", () => {
  it("follows the setting", () => {
    expect(stockShouldBeDeducted("PLACED", "PENDING")).toBe(true);
    expect(stockShouldBeDeducted("ACCEPTED", "PENDING")).toBe(false);
    expect(stockShouldBeDeducted("ACCEPTED", "ACCEPTED")).toBe(true);
    expect(stockShouldBeDeducted("COMPLETED", "READY")).toBe(false);
    expect(stockShouldBeDeducted("COMPLETED", "DELIVERED")).toBe(true);
  });
  it("is never for drafts or cancelled orders", () => { for (const r of ["PLACED", "ACCEPTED", "COMPLETED"] as const) for (const s of ["DRAFT", "HELD", "CANCELLED"] as const) expect(stockShouldBeDeducted(r, s)).toBe(false); });
});
