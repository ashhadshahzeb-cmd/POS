import { z } from "zod";
import { billTable } from "@/server/orders";
import { route } from "@/server/http";
import { key, paisa, paymentInput } from "@/server/schemas";

export const POST = route({ perm: "orders.complete", body: z.object({ expectedTotal: paisa, payments: z.array(paymentInput).max(6).default([]), idempotencyKey: key }) },
  async ({ user, params, body }) => { const o = await billTable(user, params.id, body); return { id: o.id, status: o.status, paidTotal: o.paidTotal }; });
