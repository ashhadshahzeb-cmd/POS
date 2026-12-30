import { z } from "zod";
import { route } from "@/server/http";
import { adjustStock } from "@/server/inventory";
import { key, reason } from "@/server/schemas";

export const POST = route({ perm: "inventory.adjust", body: z.object({ mode: z.enum(["COUNT", "ADD", "REMOVE", "WASTE"]), quantity: z.number().min(0).max(10_000_000), reason, unitCost: z.number().min(0).max(1_000_000_000).nullish(), idempotencyKey: key }).refine((b) => b.mode === "COUNT" || b.quantity > 0, "Enter a quantity above zero") },
  async ({ user, params, body }) => { await adjustStock(user, params.id, body); });
