import { audit, publish } from "./audit";
import type { Actor } from "./auth";
import { costInclude, unitCostOf } from "./costing";
import { db, type Tx } from "./db";
import { AppError } from "./errors";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
async function uniqueSlug(tx: Tx, model: "product" | "category", name: string) {
  const base = slugify(name);
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const taken = model === "product" ? await tx.product.findUnique({ where: { slug } }) : await tx.category.findUnique({ where: { slug } });
    if (!taken) return slug;
  }
}

/** The menu as staff or customers may order from it. Contains no costs. */
export async function sellableMenu(audience: "pos" | "online") {
  const online = audience === "online";
  return db.category.findMany({
    where: { deletedAt: null, isActive: true }, orderBy: { sortOrder: "asc" },
    select: {
      id: true, name: true, color: true,
      products: {
        where: { deletedAt: null, isHidden: false, ...(online ? { showOnline: true } : {}), variants: { some: { deletedAt: null } } },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: {
          id: true, name: true, description: true, imageId: true, isAvailable: true, isCombo: true,
          variants: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, price: true, isAvailable: true } },
          addons: { where: { addon: { isActive: true, deletedAt: null } }, select: { addon: { select: { id: true, name: true, price: true } } } },
          comboItems: { select: { quantity: true, variant: { select: { name: true, product: { select: { name: true } } } } } },
        },
      },
    },
  });
}

export async function adminMenu(seesCost: boolean) {
  const [categories, products, addons] = await Promise.all([
    db.category.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
    db.product.findMany({
      where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { variants: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" }, include: costInclude }, addons: true, comboItems: true },
    }),
    db.addon.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, include: { recipe: true } }),
  ]);
  return {
    categories,
    addons: addons.map((a) => ({ ...a, cost: seesCost ? a.cost : null, recipe: a.recipe.map((r) => ({ inventoryItemId: r.inventoryItemId, quantity: Number(r.quantity) })) })),
    products: products.map((p) => ({
      ...p, addonIds: p.addons.map((a) => a.addonId), addons: undefined,
      variants: p.variants.map((v) => ({
        id: v.id, name: v.name, price: v.price, isAvailable: v.isAvailable, cost: seesCost ? v.cost : null,
        unitCost: seesCost ? unitCostOf(v) : null,
        recipe: v.recipe.map((r) => ({ inventoryItemId: r.inventoryItemId, quantity: Number(r.quantity) })),
      })),
    })),
  };
}

type Recipe = { inventoryItemId: string; quantity: number }[];
export type ProductInput = {
  name: string; description: string | null; categoryId: string; imageId?: string | null;
  isAvailable: boolean; isHidden: boolean; showOnline: boolean; isCombo: boolean; sortOrder: number;
  variants: { id?: string | null; name: string; price: number; cost?: number | null; isAvailable: boolean; recipe: Recipe }[];
  addonIds: string[]; comboItems: { variantId: string; quantity: number }[];
};

export async function saveProduct(actor: Actor, id: string | null, i: ProductInput, seesCost: boolean) {
  const { variants, addonIds, comboItems, ...data } = i;
  if (i.isCombo && !comboItems.length) throw new AppError("Add at least one item to the combo.");
  if (new Set(variants.map((v) => v.name.toLowerCase())).size !== variants.length) throw new AppError("Two sizes have the same name.");
  return db.$transaction(async (tx) => {
    const before = id ? await tx.product.findUniqueOrThrow({ where: { id }, include: { variants: { where: { deletedAt: null } } } }) : null;
    const p = before
      ? await tx.product.update({ where: { id: before.id }, data })
      : await tx.product.create({ data: { ...data, slug: await uniqueSlug(tx, "product", i.name) } });
    const keep = variants.flatMap((v) => (v.id ? [v.id] : []));
    if (keep.some((k) => !before?.variants.some((v) => v.id === k))) throw new AppError("One of the sizes belongs to another product.");
    // Sizes are retired, not deleted, because past orders still point at them.
    await tx.productVariant.updateMany({ where: { productId: p.id, deletedAt: null, id: { notIn: keep } }, data: { deletedAt: new Date() } });
    for (const [sortOrder, v] of variants.entries()) {
      const fields = { name: v.name, price: v.price, isAvailable: v.isAvailable, sortOrder, ...(seesCost ? { cost: v.cost ?? null } : {}) };
      const row = v.id ? await tx.productVariant.update({ where: { id: v.id }, data: fields }) : await tx.productVariant.create({ data: { ...fields, productId: p.id } });
      await tx.recipeItem.deleteMany({ where: { variantId: row.id } });
      if (v.recipe.length) await tx.recipeItem.createMany({ data: v.recipe.map((r) => ({ ...r, variantId: row.id })) });
    }
    await tx.productAddon.deleteMany({ where: { productId: p.id } });
    await tx.productAddon.createMany({ data: [...new Set(addonIds)].map((addonId) => ({ addonId, productId: p.id })) });
    await tx.comboItem.deleteMany({ where: { productId: p.id } });
    if (i.isCombo) {
      const own = await tx.productVariant.count({ where: { id: { in: comboItems.map((c) => c.variantId) }, OR: [{ productId: p.id }, { product: { isCombo: true } }] } });
      if (own) throw new AppError("A combo cannot contain itself or another combo.");
      await tx.comboItem.createMany({ data: comboItems.map((c) => ({ ...c, productId: p.id })) });
    }
    await audit(tx, actor, before ? "menu.product_edited" : "menu.product_added", "Product", p.id, `${p.name} ${before ? "edited" : "added"}`, {
      pricesBefore: before?.variants.map((v) => ({ name: v.name, price: v.price })), pricesAfter: variants.map((v) => ({ name: v.name, price: v.price })),
    });
    await publish(tx, { t: "menu" });
    return p;
  });
}
export function setAvailability(actor: Actor, id: string, isAvailable: boolean) {
  return db.$transaction(async (tx) => {
    const p = await tx.product.update({ where: { id }, data: { isAvailable } });
    await audit(tx, actor, "menu.availability", "Product", id, `${p.name} marked ${isAvailable ? "available" : "sold out"}`);
    await publish(tx, { t: "menu" });
    return p;
  });
}
export function deleteProduct(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const inCombo = await tx.comboItem.findFirst({ where: { variant: { productId: id }, product: { deletedAt: null } }, include: { product: true } });
    if (inCombo) throw new AppError(`This item is part of "${inCombo.product.name}". Remove it from that combo first.`, 409);
    const p = await tx.product.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, actor, "menu.product_removed", "Product", id, `${p.name} removed from the menu`);
    await publish(tx, { t: "menu" });
  });
}

export function saveCategory(actor: Actor, id: string | null, data: { name: string; color: string; sortOrder: number; isActive: boolean }) {
  return db.$transaction(async (tx) => {
    const c = id ? await tx.category.update({ where: { id }, data }) : await tx.category.create({ data: { ...data, slug: await uniqueSlug(tx, "category", data.name) } });
    await audit(tx, actor, "menu.category_saved", "Category", c.id, `Category ${c.name} saved`, data);
    await publish(tx, { t: "menu" });
    return c;
  });
}
export function deleteCategory(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const n = await tx.product.count({ where: { categoryId: id, deletedAt: null } });
    if (n) throw new AppError(`Move or remove the ${n} item(s) in this category first.`, 409);
    const c = await tx.category.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, actor, "menu.category_removed", "Category", id, `Category ${c.name} removed`);
    await publish(tx, { t: "menu" });
  });
}
export function saveAddon(actor: Actor, id: string | null, { recipe, cost, ...data }: { name: string; price: number; cost?: number | null; isActive: boolean; recipe: Recipe }, seesCost: boolean) {
  return db.$transaction(async (tx) => {
    const fields = { ...data, ...(seesCost ? { cost: cost ?? null } : {}) };
    const a = id ? await tx.addon.update({ where: { id }, data: fields }) : await tx.addon.create({ data: fields });
    await tx.recipeItem.deleteMany({ where: { addonId: a.id } });
    if (recipe.length) await tx.recipeItem.createMany({ data: recipe.map((r) => ({ ...r, addonId: a.id })) });
    await audit(tx, actor, "menu.addon_saved", "Addon", a.id, `Extra ${a.name} saved`, data);
    await publish(tx, { t: "menu" });
    return a;
  });
}
export function deleteAddon(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const a = await tx.addon.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, actor, "menu.addon_removed", "Addon", id, `Extra ${a.name} removed`);
    await publish(tx, { t: "menu" });
  });
}
