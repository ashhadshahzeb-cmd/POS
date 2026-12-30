import { z } from "zod";
import { refundOrder } from "@/server/orders";
import { route } from "@/server/http";
import { id, key, positivePaisa, reason } from "@/server/schemas";

export const POST = route({ perm: ["payments.refund", "orders.edit"], body: z.object({ amount: positivePaisa, methodId: id, reason, idempotencyKey: key }) },
  async ({ user, params, body }) => { await refundOrder(user, params.id, body); });
