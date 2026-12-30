import { db } from "@/server/db";
import { route } from "@/server/http";
import { getSettings } from "@/server/settings";

export const GET = route({ perm: "settings.manage" }, async () => {
  const [settings, tables, methods] = await Promise.all([
    getSettings(), db.diningTable.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
    db.paymentMethod.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);
  return { settings, tables, methods };
});
