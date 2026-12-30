import { z } from "zod";
import { takePayment } from "@/server/orders";
import { route } from "@/server/http";
import { key, paymentInput } from "@/server/schemas";

export const POST = route({ perm: "payments.take", body: z.object({ payments: z.array(paymentInput).min(1).max(6), idempotencyKey: key }) },
  async ({ user, params, body }) => { const o = await takePayment(user, params.id, body.payments, body.idempotencyKey); return { id: o.id, status: o.status, paidTotal: o.paidTotal }; });
