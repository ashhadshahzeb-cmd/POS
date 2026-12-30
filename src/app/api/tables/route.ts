import { audit, publish } from "@/server/audit";
import { db } from "@/server/db";
import { route } from "@/server/http";
import { tableBody } from "@/server/config-schemas";

export const POST = route({ perm: "settings.manage", body: tableBody }, ({ user, body }) => db.$transaction(async (tx) => {
  const t = await tx.diningTable.create({ data: body });
  await audit(tx, user, "table.added", "DiningTable", t.id, `Table ${t.name} added`);
  await publish(tx, { t: "settings" });
  return t;
}));
