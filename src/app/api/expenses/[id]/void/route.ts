import { z } from "zod";
import { voidExpense } from "@/server/expenses";
import { route } from "@/server/http";
import { reason } from "@/server/schemas";

export const POST = route({ perm: "expenses.manage", body: z.object({ reason }) }, async ({ user, params, body }) => { await voidExpense(user, params.id, body.reason); });
