import { audit, publish } from "@/server/audit";
import { methodBody } from "@/server/config-schemas";
import { db } from "@/server/db";
import { route } from "@/server/http";

export const POST = route({ perm: "settings.manage", body: methodBody }, ({ user, body }) => db.$transaction(async (tx) => {
  const m = await tx.paymentMethod.create({ data: { ...body, key: `custom_${Date.now().toString(36)}` } });
  await audit(tx, user, "method.added", "PaymentMethod", m.id, `Payment method ${m.name} added`);
  await publish(tx, { t: "settings" });
  return m;
}));

export const GET = route({ perm: ["pos.use", "payments.take", "payments.refund", "orders.edit", "expenses.manage"] }, () =>
  db.paymentMethod.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, kind: true } }));
