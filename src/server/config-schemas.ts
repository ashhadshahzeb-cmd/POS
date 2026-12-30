import { z } from "zod";
import { text } from "./schemas";

const name = z.string().trim().min(1, "Enter a name").max(40);
export const tableBody = z.object({ name: z.string().trim().min(1, "Enter a name").max(20), seats: z.number().int().min(1).max(50), area: text(40), sortOrder: z.number().int().min(0).max(9999), isActive: z.boolean() });
export const methodBody = z.object({ name, kind: z.enum(["CASH", "CARD", "BANK", "WALLET", "OTHER"]), isActive: z.boolean(), sortOrder: z.number().int().min(0).max(999) });
