import { OPEN_STATUSES } from "@/lib/workflow";
import { db } from "@/server/db";
import { route } from "@/server/http";
import { sellableMenu } from "@/server/menu";
import { getSettings } from "@/server/settings";

export const GET = route({ perm: "pos.use" }, async () => {
  const [s, menu, tables, methods, drafts] = await Promise.all([
    getSettings(), sellableMenu("pos"),
    db.diningTable.findMany({
      where: { isActive: true, deletedAt: null }, orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, seats: true, area: true, orders: { where: { status: { in: [...OPEN_STATUSES] } }, select: { id: true, orderNumber: true, total: true, paidTotal: true, status: true, placedAt: true } } },
    }),
    db.paymentMethod.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, kind: true } }),
    db.order.count({ where: { status: { in: ["DRAFT", "HELD"] } } }),
  ]);
  return {
    menu, tables, methods, drafts,
    tax: s.tax.enabled ? { name: s.tax.name, rateBps: s.tax.rateBps, inclusive: s.tax.inclusive } : null,
    discount: s.discount, currency: s.restaurant.currency,
    autoPrint: s.receipt.autoPrint, autoPrintKitchen: s.receipt.autoPrintKitchen, receiptSize: s.receipt.size,
  };
});
