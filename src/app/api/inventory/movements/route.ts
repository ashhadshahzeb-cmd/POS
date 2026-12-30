import { z } from "zod";
import { route } from "@/server/http";
import { movements } from "@/server/inventory";

export const GET = route({ perm: "inventory.view", query: z.object({ itemId: z.string().optional(), type: z.enum(["OPENING", "PURCHASE", "SALE", "SALE_REVERSAL", "ADJUSTMENT", "WASTAGE"]).optional(), page: z.coerce.number().int().min(1).default(1) }) },
  async ({ query }) => (await movements(query)).map(({ unitCost: _c, ...m }) => m));
