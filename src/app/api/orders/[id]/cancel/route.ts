import { z } from "zod";
import { cancelOrder } from "@/server/orders";
import { route } from "@/server/http";
import { id, reason } from "@/server/schemas";

export const POST = route({ perm: ["orders.cancel", "orders.edit"], body: z.object({ reason, stock: z.enum(["RESTOCK", "WASTE"]).nullish(), refundMethodId: id.nullish() }) },
  async ({ user, params, body }) => { await cancelOrder(user, params.id, body); });
