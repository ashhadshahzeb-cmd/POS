import type { Settings } from "@/lib/settings-schema";
import type { Tx } from "./db";

/** Atomic counter. Concurrent callers queue on the row, so two orders never share a number. */
export async function nextCounter(tx: Tx, key: string) {
  const [row] = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "Counter" ("key", "value") VALUES (${key}, 1)
    ON CONFLICT ("key") DO UPDATE SET "value" = "Counter"."value" + 1 RETURNING "value"`;
  return row.value;
}
const join = (...p: string[]) => p.filter(Boolean).join("-");
export const formatOrderNumber = (prefix: string, daily: boolean, date: string, n: number) =>
  daily ? join(prefix, date.slice(2).replaceAll("-", ""), String(n).padStart(3, "0")) : join(prefix, String(n).padStart(6, "0"));

export async function nextOrderNumber(tx: Tx, s: Settings, businessDate: string) {
  const { orderPrefix, dailyReset } = s.numbering;
  const n = await nextCounter(tx, dailyReset ? `order:${businessDate}` : "order");
  return formatOrderNumber(orderPrefix, dailyReset, businessDate, n);
}
export async function nextReceiptNumber(tx: Tx, s: Settings) {
  return join(s.numbering.receiptPrefix, String(await nextCounter(tx, "receipt")).padStart(6, "0"));
}
/** Runs callers with the same key one at a time until their transaction ends. */
export const lockKey = (tx: Tx, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
