import { OPEN_STATUSES } from "@/lib/workflow";
import { audit, publish } from "@/server/audit";
import { tableBody } from "@/server/config-schemas";
import { db } from "@/server/db";
import { conflict } from "@/server/errors";
import { route } from "@/server/http";

export const PUT = route({ perm: "settings.manage", body: tableBody }, ({ user, params, body }) => db.$transaction(async (tx) => {
  const t = await tx.diningTable.update({ where: { id: params.id }, data: body });
  await audit(tx, user, "table.edited", "DiningTable", t.id, `Table ${t.name} edited`);
  await publish(tx, { t: "settings" });
  return t;
}));
export const DELETE = route({ perm: "settings.manage" }, ({ user, params }) => db.$transaction(async (tx) => {
  if (await tx.order.count({ where: { tableId: params.id, status: { in: [...OPEN_STATUSES] } } })) throw conflict("This table has an open order.");
  const t = await tx.diningTable.findUniqueOrThrow({ where: { id: params.id } });
  // Renaming frees the name for a new table while old orders keep their link.
  await tx.diningTable.update({ where: { id: t.id }, data: { deletedAt: new Date(), name: `${t.name} (removed ${Date.now()})` } });
  await audit(tx, user, "table.removed", "DiningTable", t.id, `Table ${t.name} removed`);
  await publish(tx, { t: "settings" });
}));
