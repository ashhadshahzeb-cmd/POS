import { describe, expect, it } from "vitest";
import { ingredientsOf, unitCostOf, type CostedVariant } from "@/server/costing";

const line = (inventoryItemId: string, quantity: number, avgCost: number) => ({ inventoryItemId, quantity, inventoryItem: { avgCost } });
const single = (recipe: ReturnType<typeof line>[], cost: number | null = null): CostedVariant => ({ recipe, cost, product: { isCombo: false, comboItems: [] } });
describe("item cost", () => {
  it("comes from the recipe before the typed cost", () => expect(unitCostOf(single([line("chicken", 0.3, 62_000), line("oil", 0.05, 52_000)], 1))).toBe(21_200));
  it("falls back to the typed cost, or unknown", () => { expect(unitCostOf(single([], 9_000))).toBe(9_000); expect(unitCostOf(single([]))).toBeNull(); });
  it("includes extras, and is unknown when an extra's cost is", () => { expect(unitCostOf(single([], 9_000), [{ recipe: [], cost: 500 }])).toBe(9_500); expect(unitCostOf(single([], 9_000), [{ recipe: [], cost: null }])).toBeNull(); });
});
describe("combos", () => {
  const combo: CostedVariant = { recipe: [line("box", 1, 2_000)], cost: null, product: { isCombo: true, comboItems: [{ quantity: 2, variant: { recipe: [line("bun", 1, 2_500), line("chicken", 0.2, 60_000)], cost: null } }, { quantity: 1, variant: { recipe: [line("chicken", 0.1, 60_000)], cost: null } }] } };
  it("cost the sum of their parts", () => expect(unitCostOf(combo)).toBe(2_000 + 2 * 14_500 + 6_000));
  it("use each ingredient once, with quantities added up", () => { const n = ingredientsOf(combo); expect(n.get("chicken")!.quantity).toBeCloseTo(0.5); expect(n.get("bun")!.quantity).toBe(2); expect(n.get("box")!.quantity).toBe(1); });
});
