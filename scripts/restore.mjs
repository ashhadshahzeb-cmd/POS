// Puts a backup back. Everything happens in one transaction: it all works, or nothing changes.
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { from as copyFrom } from "pg-copy-streams";
import { connect, describe, q } from "./backup-lib.mjs";

const folder = process.argv.slice(2).find((a) => !a.startsWith("--")), replace = process.argv.includes("--replace");
if (!folder) { console.error("Say which backup to restore: npm run db:restore -- backups/pioneer-2026-01-31T10-00-00Z"); process.exit(1); }
const dir = resolve(folder);
const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
if (manifest.app !== "pioneer-broast" || manifest.format !== 1) { console.error("That folder is not a Pioneer Broast backup."); process.exit(1); }
const client = await connect();
try {
  await client.query("BEGIN");
  const { tables, migration } = await describe(client);
  if (migration !== manifest.migration) throw new Error(`The backup is from database version ${manifest.migration}, but this database is at ${migration}. Use the matching app version, restore, then update.`);
  const target = new URL(process.env.DATABASE_URL), where = `${target.hostname}${target.pathname}`;
  const orders = Number((await client.query(`SELECT count(*) AS n FROM "Order"`)).rows[0].n);
  if (orders && !replace) throw new Error(`${where} already holds ${orders} orders. Restoring erases everything in it. If that is what you want, back it up first, then add --replace.`);
  await client.query(`TRUNCATE ${[...tables.map((t) => q(t.name)), '"Session"', '"ApprovalToken"'].join(", ")}`);
  for (const t of tables) {
    const saved = manifest.tables.find((x) => x.name === t.name);
    if (!saved) throw new Error(`The backup has no data file for ${t.name}.`);
    const stream = client.query(copyFrom(`COPY ${q(t.name)} (${saved.columns.map(q).join(", ")}) FROM STDIN`));
    await pipeline(createReadStream(join(dir, `${t.name}.copy.gz`)), createGunzip(), stream);
    if (stream.rowCount !== saved.rows) throw new Error(`${t.name}: expected ${saved.rows} rows but loaded ${stream.rowCount}.`);
  }
  await client.query("COMMIT");
  console.log(`Restored ${manifest.tables.reduce((s, t) => s + t.rows, 0)} rows from ${manifest.createdAt} into ${where}. Everyone must sign in again.`);
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(`Nothing was changed. ${e.message}`);
  process.exitCode = 1;
} finally { await client.end(); }
