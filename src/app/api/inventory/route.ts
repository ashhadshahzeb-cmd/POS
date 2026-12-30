import { z } from "zod";
import { can } from "@/server/auth";
import { route } from "@/server/http";
import { createItem, listInventory } from "@/server/inventory";
import { itemBody } from "@/server/stock-schemas";

export const GET = route({ perm: "inventory.view" }, async ({ user }) => {
  const items = await listInventory(), cost = can(user, "costs.view");
  return { items: items.map((i) => ({ ...i, avgCost: cost ? i.avgCost : null, value: cost ? i.value : null })) };
});
export const POST = route({ perm: "inventory.manage", body: itemBody.extend({ openingQty: z.number().min(0).max(10_000_000), openingCost: z.number().min(0).max(1_000_000_000) }) }, ({ user, body }) => createItem(user, body));
