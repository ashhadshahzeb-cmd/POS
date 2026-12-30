import { z } from "zod";
import { addExpense } from "@/server/expenses";
import { db } from "@/server/db";
import { route } from "@/server/http";
import { id, isoDate, key, positivePaisa, text } from "@/server/schemas";

export const GET = route({ perm: "expenses.manage", query: z.object({ from: isoDate, to: isoDate }) }, async ({ query }) => {
  const [expenses, categories, methods] = await Promise.all([
    db.expense.findMany({ where: { date: { gte: query.from, lte: query.to } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: { category: true, method: { select: { name: true } }, user: { select: { name: true } } } }),
    db.expenseCategory.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }), db.paymentMethod.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  return { expenses, categories, methods };
});
export const POST = route({ perm: "expenses.manage", body: z.object({ categoryId: id, amount: positivePaisa, date: isoDate, description: text(200), methodId: id, attachmentId: id.nullish(), idempotencyKey: key }) },
  ({ user, body }) => addExpense(user, body));
