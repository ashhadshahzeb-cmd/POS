import { weightedAverageCost } from "@/lib/pricing";
import { audit, publish } from "./audit";
import type { Actor } from "./auth";
import { db } from "./db";
import { AppError, conflict } from "./errors";
import { lockKey } from "./numbering";
import { getSettings, today } from "./settings";

export async function listInventory() {
  const rows = await db.inventoryItem.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } });
  return rows.map((r) => ({ ...r, value: Math.round(Number(r.quantity) * Number(r.avgCost)), low: Number(r.quantity) <= Number(r.minLevel) }));
}

type ItemInput = { name: string; sku: string | null; type: "RAW" | "FINISHED"; unit: string; minLevel: number };
export function createItem(actor: Actor, i: ItemInput & { openingQty: number; openingCost: number }) {
  const { openingQty, openingCost, ...data } = i;
  return db.$transaction(async (tx) => {
    const item = await tx.inventoryItem.create({ data: { ...data, quantity: openingQty, avgCost: openingCost } });
    if (openingQty > 0)
      await tx.stockMovement.create({ data: { inventoryItemId: item.id, type: "OPENING", quantity: openingQty, balanceAfter: openingQty, unitCost: openingCost, reason: "Opening stock", userId: actor.id, businessDate: today(await getSettings(tx)) } });
    await audit(tx, actor, "stock.created", "InventoryItem", item.id, `Stock item ${item.name} added`, i);
    await publish(tx, { t: "stock" });
    return item;
  });
}
export function updateItem(actor: Actor, id: string, i: Partial<ItemInput>) {
  return db.$transaction(async (tx) => {
    const item = await tx.inventoryItem.update({ where: { id }, data: i });
    await audit(tx, actor, "stock.edited", "InventoryItem", id, `Stock item ${item.name} edited`, i);
    await publish(tx, { t: "stock" });
    return item;
  });
}
export function deleteItem(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const used = await tx.recipeItem.count({ where: { inventoryItemId: id } });
    if (used) throw conflict(`This item is used in ${used} recipe line(s). Remove it from those recipes first.`);
    const item = await tx.inventoryItem.update({ where: { id }, data: { deletedAt: new Date(), sku: null } });
    await audit(tx, actor, "stock.removed", "InventoryItem", id, `Stock item ${item.name} removed`);
  });
}

/** COUNT sets the level to what was counted. ADD, REMOVE and WASTE change it by an amount. */
export function adjustStock(actor: Actor, id: string, i: { mode: "COUNT" | "ADD" | "REMOVE" | "WASTE"; quantity: number; reason: string; unitCost?: number | null; idempotencyKey: string }) {
  return db.$transaction(async (tx) => {
    const key = `stock:${i.idempotencyKey}`;
    await lockKey(tx, key);
    if (await tx.requestKey.findUnique({ where: { key } })) return tx.inventoryItem.findUniqueOrThrow({ where: { id } });
    await tx.requestKey.create({ data: { key, entityId: id } });
    await tx.$queryRaw`SELECT id FROM "InventoryItem" WHERE id = ${id} FOR UPDATE`;
    const before = await tx.inventoryItem.findUniqueOrThrow({ where: { id } });
    const change = i.mode === "COUNT" ? i.quantity - Number(before.quantity) : i.mode === "ADD" ? i.quantity : -i.quantity;
    if (change === 0) throw new AppError("That would not change the stock level.");
    // New stock bought at a new price moves the average cost, which recipes and profit are worked out from.
    const newCost = i.mode === "ADD" && i.unitCost != null ? i.unitCost : null;
    const item = await tx.inventoryItem.update({ where: { id }, data: { quantity: { increment: change }, ...(newCost === null ? {} : { avgCost: weightedAverageCost(Number(before.quantity), Number(before.avgCost), change, newCost) }) } });
    await tx.stockMovement.create({
      data: { inventoryItemId: id, type: i.mode === "WASTE" ? "WASTAGE" : "ADJUSTMENT", quantity: change, balanceAfter: item.quantity, unitCost: newCost ?? item.avgCost, reason: i.reason, userId: actor.id, businessDate: today(await getSettings(tx)) },
    });
    await audit(tx, actor, "stock.adjusted", "InventoryItem", id, `${item.name}: ${i.mode.toLowerCase()} ${i.quantity} ${item.unit}`, { from: Number(before.quantity), to: Number(item.quantity), reason: i.reason, unitCost: newCost ?? undefined });
    await publish(tx, { t: "stock" });
    return item;
  });
}

export const movements = (f: { itemId?: string; type?: string; page: number }) => db.stockMovement.findMany({
  where: { inventoryItemId: f.itemId, type: f.type as "SALE" | undefined },
  include: { inventoryItem: { select: { name: true, unit: true } }, user: { select: { name: true } }, order: { select: { orderNumber: true } }, purchase: { select: { number: true } } },
  orderBy: { createdAt: "desc" }, skip: (f.page - 1) * 50, take: 50,
});
