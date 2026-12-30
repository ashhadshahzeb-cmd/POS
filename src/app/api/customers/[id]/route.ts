import { z } from "zod";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { route } from "@/server/http";
import { text } from "@/server/schemas";

export const PATCH = route({ perm: "customers.view", body: z.object({ name: text(80), address: text(300), area: text(60), notes: text(300) }) }, ({ user, params, body }) => db.$transaction(async (tx) => {
  await tx.customer.update({ where: { id: params.id }, data: body });
  await audit(tx, user, "customer.edited", "Customer", params.id, "Customer details edited");
}));
