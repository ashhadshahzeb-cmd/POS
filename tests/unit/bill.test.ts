import { describe, expect, it } from "vitest";
import { mergeLines } from "@/lib/bill";

const line = (x: object = {}) => ({ name: "Zinger", variant: null, addons: [] as string[], note: null, quantity: 1, unitPrice: 500, lineTotal: 500, ...x });
describe("bill lines", () => {
  it("joins the same item from different rounds", () => expect(mergeLines([line({ quantity: 2, lineTotal: 1000 }), line()])).toEqual([line({ quantity: 3, lineTotal: 1500 })]));
  it("keeps items apart when the size, extras, note or price differ", () =>
    expect(mergeLines([line(), line({ variant: "Large" }), line({ addons: ["Cheese"] }), line({ note: "No mayo" }), line({ unitPrice: 550, lineTotal: 550 })])).toHaveLength(5));
});
