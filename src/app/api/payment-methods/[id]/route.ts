import { audit, publish } from "@/server/audit";
import { methodBody } from "@/server/config-schemas";
import { db } from "@/server/db";
import { conflict } from "@/server/errors";
import { route } from "@/server/http";

export const PUT = route({ perm: "settings.manage", body: methodBody }, ({ user, params, body }) => db.$transaction(async (tx) => {
  const before = await tx.paymentMethod.findUniqueOrThrow({ where: { id: params.id } });
  // Changing cash to non-cash would silently rewrite past cash totals.
  if (before.kind !== body.kind && (await tx.payment.count({ where: { methodId: before.id } }))) throw conflict("This method already has payments, so its type cannot change. Add a new method instead.");
  const m = await tx.paymentMethod.update({ where: { id: params.id }, data: body });
  await audit(tx, user, "method.edited", "PaymentMethod", m.id, `Payment method ${m.name} edited`, { before, after: body });
  await publish(tx, { t: "settings" });
  return m;
}));
