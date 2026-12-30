import { z } from "zod";
import { need } from "@/server/auth";
import { logPrint, receiptData } from "@/server/receipts";
import { route } from "@/server/http";

const kind = z.enum(["customer", "admin", "kitchen"]);
export const GET = route({ perm: ["receipts.customer", "receipts.admin", "kitchen.view", "pos.use"], query: z.object({ kind }) }, ({ user, params, query }) => receiptData(user, params.id, query.kind));
export const POST = route({ perm: ["receipts.customer", "receipts.admin", "kitchen.view", "pos.use"], body: z.object({ kinds: z.array(kind).min(1).max(3), size: z.enum(["58", "80", "a4"]) }) },
  async ({ user, params, body }) => {
    if (body.kinds.includes("customer")) need(user, "receipts.customer");
    if (body.kinds.includes("admin")) need(user, "receipts.admin");
    await logPrint(user, params.id, body.kinds, body.size);
  });
