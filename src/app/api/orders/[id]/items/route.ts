import { z } from "zod";
import { addItems } from "@/server/orders";
import { route } from "@/server/http";
import { key, orderItemInput } from "@/server/schemas";

export const POST = route({ perm: "orders.edit", body: z.object({ items: z.array(orderItemInput).min(1).max(100), idempotencyKey: key }) },
  async ({ user, params, body }) => { const o = await addItems(user, params.id, body.items, body.idempotencyKey); return { id: o.id, orderNumber: o.orderNumber }; });
