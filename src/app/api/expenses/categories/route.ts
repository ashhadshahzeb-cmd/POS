import { z } from "zod";
import { db } from "@/server/db";
import { route } from "@/server/http";

export const POST = route({ perm: "expenses.manage", body: z.object({ name: z.string().trim().min(1).max(40) }) }, ({ body }) => db.expenseCategory.create({ data: body }));
