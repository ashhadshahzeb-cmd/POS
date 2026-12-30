import { stockShouldBeDeducted } from "@/lib/workflow";
import type { Settings } from "@/lib/settings-schema";
import type { Actor } from "./auth";
import { publish } from "./audit";
import { costInclude, ingredientsOf, unitCostOf } from "./costing";
import type { Tx } from "./db";
import { today } from "./settings";

const itemInclude = {
  variant: { include: costInclude },
  addons: { include: { addon: { include: { recipe: { include: { inventoryItem: true } } } } } },
} as const;

type Move = {
  inventoryItemId: string; type: "SALE" | "SALE_REVERSAL" | "WASTAGE"; quantity: number; unitCost: number;
  orderItemId: string; reason?: string;
};

/** Applies movements in a fixed order so two orders sharing ingredients cannot deadlock. */
async function apply(tx: Tx, actor: Actor | null, s: Settings, orderId: string, moves: Move[]) {
  if (!moves.length) return;
  const businessDate = today(s);
  for (const m of moves.sort((a, b) => a.inventoryItemId.localeCompare(b.inventoryItemId))) {
    const item = await tx.inventoryItem.update({ where: { id: m.inventoryItemId }, data: { quantity: { increment: m.quantity } } });
    await tx.stockMovement.create({ data: { ...m, orderId, userId: actor?.id, balanceAfter: item.quantity, businessDate } });
  }
  await publish(tx, { t: "stock" });
}

async function reversalMoves(tx: Tx, orderItemId: string, units: number, deducted: number, reason: string): Promise<Move[]> {
  const past = await tx.stockMovement.groupBy({
    by: ["inventoryItemId", "unitCost"], where: { orderItemId, type: { in: ["SALE", "SALE_REVERSAL"] } }, _sum: { quantity: true },
  });
  // Works from what was really taken, so a recipe edited since then cannot distort the return.
  return past
    .map((p) => ({ inventoryItemId: p.inventoryItemId, type: "SALE_REVERSAL" as const, unitCost: Number(p.unitCost), orderItemId, reason, quantity: (-Number(p._sum.quantity ?? 0) * units) / deducted }))
    .filter((m) => m.quantity > 0);
}

/**
 * Brings stock in line with the order. Each item remembers how many units have been deducted, so
 * calling this after every status change or edit never deducts twice.
 */
export async function syncStock(tx: Tx, actor: Actor | null, s: Settings, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { where: { voidedAt: null }, include: itemInclude } } });
  if (!stockShouldBeDeducted(s.inventory.deductOn, order.status)) return;
  const moves: Move[] = [];
  for (const item of order.items) {
    const delta = item.quantity - item.stockDeductedQty;
    if (delta <= 0) continue;
    const addons = item.addons.map((a) => a.addon);
    for (const [inventoryItemId, n] of ingredientsOf(item.variant, addons))
      moves.push({ inventoryItemId, type: "SALE", quantity: -n.quantity * delta, unitCost: n.unitCost, orderItemId: item.id });
    await tx.orderItem.update({ where: { id: item.id }, data: { stockDeductedQty: item.quantity, unitCost: unitCostOf(item.variant, addons) } });
  }
  await apply(tx, actor, s, orderId, moves);
}

/**
 * Settles stock for units that will not be sold. RESTOCK puts back anything already taken.
 * WASTE records the ingredients as wastage, whether or not they had been deducted as a sale.
 */
export async function settleUnsold(
  tx: Tx, actor: Actor | null, s: Settings, orderId: string,
  item: { id: string; stockDeductedQty: number }, units: number, how: "RESTOCK" | "WASTE", reason: string, recordOn = item.id,
) {
  const moves: Move[] = [];
  const back = Math.min(units, item.stockDeductedQty);
  if (back > 0) {
    moves.push(...(await reversalMoves(tx, item.id, back, item.stockDeductedQty, reason)));
    await tx.orderItem.update({ where: { id: item.id }, data: { stockDeductedQty: { decrement: back } } });
  }
  if (how === "WASTE") {
    const full = await tx.orderItem.findUniqueOrThrow({ where: { id: item.id }, include: itemInclude });
    for (const [inventoryItemId, n] of ingredientsOf(full.variant, full.addons.map((a) => a.addon)))
      moves.push({ inventoryItemId, type: "WASTAGE", quantity: -n.quantity * units, unitCost: n.unitCost, orderItemId: recordOn, reason });
  }
  await apply(tx, actor, s, orderId, moves);
}
