import { z } from "zod";
import { voidItem } from "@/server/orders";
import { route } from "@/server/http";
import { id, reason } from "@/server/schemas";

export const POST = route({ perm: "orders.edit", body: z.object({ quantity: z.number().int().min(1), expectedQuantity: z.number().int().min(1), reason, alsoItemIds: z.array(id).max(100).default([]) }) },
  async ({ user, params, body }) => { await voidItem(user, params.id, params.itemId, body); });
