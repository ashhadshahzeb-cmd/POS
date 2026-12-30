import { z } from "zod";
import { createApproval } from "@/server/auth";
import { rateLimit, route } from "@/server/http";

export const POST = route({ perm: ["pos.use", "orders.edit"], body: z.object({ username: z.string().min(1).max(60), password: z.string().min(1).max(200), permission: z.string().max(60) }) }, ({ user, body }) => {
  rateLimit(`approve:${user.id}`, 15, 10 * 60_000);
  return createApproval(user, body.username, body.password, body.permission);
});
