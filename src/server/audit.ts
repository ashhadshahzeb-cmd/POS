import { Prisma, type Tx } from "./db";
import type { Actor } from "./auth";

export const audit = (tx: Tx, actor: Actor | null, action: string, entity: string, entityId: string | null, summary: string, details?: unknown) =>
  tx.auditLog.create({
    data: {
      userId: actor?.id, action, entity, entityId, summary, ip: actor?.ip,
      details: details === undefined ? undefined : (JSON.parse(JSON.stringify(details)) as Prisma.InputJsonValue),
    },
  });

export type LiveEvent =
  | { t: "order"; id: string; status: string; isNew?: boolean }
  | { t: "menu" } | { t: "settings" } | { t: "stock" } | { t: "cash" };
export const CHANNEL = "pioneer_events";

/** Reaches every connected screen when, and only when, the surrounding transaction commits. */
export const publish = (tx: Tx, e: LiveEvent) => tx.$executeRaw`SELECT pg_notify(${CHANNEL}, ${JSON.stringify(e)})`;
