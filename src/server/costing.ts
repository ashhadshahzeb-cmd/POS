import type { Prisma } from "./db";

/** Everything needed to work out what one unit of a sold item uses and costs. */
export const costInclude = {
  recipe: { include: { inventoryItem: true } },
  product: {
    include: {
      category: true,
      comboItems: { include: { variant: { include: { recipe: { include: { inventoryItem: true } } } } } },
    },
  },
} satisfies Prisma.ProductVariantInclude;

type Num = number | { toString(): string };
type RecipeLine = { inventoryItemId: string; quantity: Num; inventoryItem: { avgCost: Num } };
type Costed = { recipe: RecipeLine[]; cost: number | null };
export type CostedVariant = Costed & { product: { isCombo: boolean; comboItems: { quantity: number; variant: Costed }[] } };

const recipeCost = (r: RecipeLine[]) => r.reduce((s, l) => s + Number(l.quantity) * Number(l.inventoryItem.avgCost), 0);
const ownCost = (c: Costed) => (c.recipe.length ? recipeCost(c.recipe) : c.cost);

/** Cost of one unit in paisa, or null when any part of it has no recipe and no manual cost. */
export function unitCostOf(v: CostedVariant, addons: Costed[] = []): number | null {
  let total: number;
  if (v.product.isCombo && v.product.comboItems.length) {
    total = v.recipe.length ? recipeCost(v.recipe) : 0;
    for (const c of v.product.comboItems) {
      const cost = ownCost(c.variant);
      if (cost === null) return null;
      total += cost * c.quantity;
    }
  } else {
    const own = ownCost(v);
    if (own === null) return null;
    total = own;
  }
  for (const a of addons) {
    const cost = ownCost(a);
    if (cost === null) return null;
    total += cost;
  }
  return Math.round(total);
}

/** Stock used by one unit: own recipe, combo parts and add-ons, merged by stock item. */
export function ingredientsOf(v: CostedVariant, addons: Costed[] = []) {
  const need = new Map<string, { quantity: number; unitCost: number }>();
  const add = (lines: RecipeLine[], times: number) => {
    for (const l of lines) {
      const cur = need.get(l.inventoryItemId);
      const quantity = Number(l.quantity) * times;
      if (cur) cur.quantity += quantity;
      else need.set(l.inventoryItemId, { quantity, unitCost: Number(l.inventoryItem.avgCost) });
    }
  };
  add(v.recipe, 1);
  if (v.product.isCombo) for (const c of v.product.comboItems) add(c.variant.recipe, c.quantity);
  for (const a of addons) add(a.recipe, 1);
  return need;
}
