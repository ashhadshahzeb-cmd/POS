import { can } from "@/server/auth";
import { route } from "@/server/http";
import { adminMenu } from "@/server/menu";
import { db } from "@/server/db";

export const GET = route({ perm: ["menu.manage", "menu.availability"] }, async ({ user }) => ({
  ...(await adminMenu(can(user, "costs.view"))),
  ingredients: await db.inventoryItem.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, unit: true } }),
}));
