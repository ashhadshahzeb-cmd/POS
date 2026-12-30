import { audit, publish } from "./audit";
import type { Actor } from "./auth";
import { db } from "./db";
import { conflict, notFound } from "./errors";
import { lockKey } from "./numbering";

type ExpenseInput = { categoryId: string; amount: number; date: string; description: string | null; methodId: string; attachmentId?: string | null; idempotencyKey: string };
export async function addExpense(actor: Actor, i: ExpenseInput) {
  return db.$transaction(async (tx) => {
    await lockKey(tx, `expense:${i.idempotencyKey}`);
    const seen = await tx.expense.findUnique({ where: { idempotencyKey: i.idempotencyKey } });
    if (seen) return seen;
    const e = await tx.expense.create({ data: { ...i, userId: actor.id }, include: { category: true } });
    await audit(tx, actor, "expense.added", "Expense", e.id, `${e.category.name} expense added`, { amount: e.amount, description: e.description });
    await publish(tx, { t: "cash" });
    return e;
  });
}
export async function voidExpense(actor: Actor, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const e = await tx.expense.findUnique({ where: { id } });
    if (!e) throw notFound("Expense");
    if (e.voidedAt) throw conflict("This expense was already voided.");
    await audit(tx, actor, "expense.voided", "Expense", id, "Expense voided", { amount: e.amount, reason });
    await publish(tx, { t: "cash" });
    return tx.expense.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason } });
  });
}
