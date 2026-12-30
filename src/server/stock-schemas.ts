import { z } from "zod";
import { text } from "./schemas";

export const itemBody = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80), sku: text(40), type: z.enum(["RAW", "FINISHED"]), unit: z.string().trim().min(1, "Enter a unit").max(12),
  minLevel: z.number().min(0).max(10_000_000),
});
