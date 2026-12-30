import { z } from "zod";
import { setStatus } from "@/server/orders";
import { route } from "@/server/http";
import { text } from "@/server/schemas";

export const POST = route({ perm: ["kitchen.update", "orders.complete", "pos.use"], body: z.object({ status: z.enum(["ACCEPTED", "PREPARING", "READY", "COMPLETED"]), note: text(200) }) },
  async ({ user, params, body }) => { const o = await setStatus(user, params.id, body.status, body.note); return { id: o.id, status: o.status }; });
