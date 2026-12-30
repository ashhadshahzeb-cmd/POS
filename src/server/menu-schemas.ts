import { z } from "zod";
import { id, paisa, text } from "./schemas";

const recipe = z.array(z.object({ inventoryItemId: id, quantity: z.number().positive("Recipe quantities must be above zero").max(1_000_000) })).max(40)
  .refine((r) => new Set(r.map((x) => x.inventoryItemId)).size === r.length, "The same ingredient is listed twice");
const name = z.string().trim().min(1, "Enter a name").max(80);
export const productBody = z.object({
  name, description: text(300), categoryId: id, imageId: id.nullish(), isAvailable: z.boolean(), isHidden: z.boolean(), showOnline: z.boolean(), isCombo: z.boolean(),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  variants: z.array(z.object({ id: id.nullish(), name, price: paisa, cost: paisa.nullish(), isAvailable: z.boolean().default(true), recipe: recipe.default([]) })).min(1, "Add at least one size or price").max(12),
  addonIds: z.array(id).max(40).default([]),
  comboItems: z.array(z.object({ variantId: id, quantity: z.number().int().min(1).max(50) })).max(20).default([])
    .refine((r) => new Set(r.map((x) => x.variantId)).size === r.length, "The same item is listed twice in the combo"),
});
export const categoryBody = z.object({ name, color: z.string().regex(/^#[0-9a-fA-F]{6}$/), sortOrder: z.number().int().min(0).max(9999), isActive: z.boolean() });
export const addonBody = z.object({ name, price: paisa, cost: paisa.nullish(), isActive: z.boolean(), recipe: recipe.default([]) });
