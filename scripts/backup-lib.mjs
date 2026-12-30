import { existsSync } from "node:fs";
import pg from "pg";

export const q = (name) => `"${name.replaceAll('"', '""')}"`;
export async function connect() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is blank, so nothing was done. Set it in .env first.");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  return client;
}
/** Sign-ins and one-time approvals are left out, so a stolen backup cannot be used to take over a session. */
export const SKIP = new Set(["_prisma_migrations", "Session", "ApprovalToken"]);
export async function describe(client) {
  const tables = (await client.query(`SELECT table_name AS name, array_agg(column_name::text ORDER BY ordinal_position) AS columns
    FROM information_schema.columns WHERE table_schema = 'public' GROUP BY table_name`)).rows.filter((t) => !SKIP.has(t.name));
  const links = (await client.query(`SELECT c.relname AS child, p.relname AS parent FROM pg_constraint k
    JOIN pg_class c ON c.oid = k.conrelid JOIN pg_class p ON p.oid = k.confrelid WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace`)).rows;
  const migration = (await client.query(`SELECT migration_name AS name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1`)).rows[0]?.name ?? null;
  return { tables: parentsFirst(tables, links), migration };
}
/** Orders tables so every row's parent is loaded before it. */
export function parentsFirst(tables, links) {
  const left = new Map(tables.map((t) => [t.name, t])), out = [];
  while (left.size) {
    const ready = [...left.keys()].filter((n) => !links.some((l) => l.child === n && l.parent !== n && left.has(l.parent))).sort();
    if (!ready.length) throw new Error(`Tables refer to each other in a circle: ${[...left.keys()].join(", ")}`);
    for (const n of ready) { out.push(left.get(n)); left.delete(n); }
  }
  return out;
}
/** Which backup folders are past their keep date. Anything not named like a backup is never touched. */
export function expired(names, now, keepDays) {
  if (!(keepDays > 0)) return [];
  const stamped = names.map((n) => ({ n, m: /^pioneer-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/.exec(n) })).filter((x) => x.m).sort((a, b) => a.n.localeCompare(b.n));
  // The newest backup always stays, however old it is.
  return stamped.slice(0, -1).filter(({ m }) => now - Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) > keepDays * 86_400_000).map((x) => x.n);
}
