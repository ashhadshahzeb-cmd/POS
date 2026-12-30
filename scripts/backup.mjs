// Writes a consistent copy of every table while the restaurant keeps working.
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { to as copyTo } from "pg-copy-streams";
import { connect, describe, expired, q } from "./backup-lib.mjs";

const client = await connect();
const root = resolve(process.env.BACKUP_DIR || "./backups");
const name = `pioneer-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}Z`;
const working = join(root, `${name}.partial`);
try {
  await mkdir(working, { recursive: true });
  // One read-only snapshot, so orders and their payments always match.
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const { tables, migration } = await describe(client), manifest = { app: "pioneer-broast", format: 1, createdAt: new Date().toISOString(), migration, tables: [] };
  for (const t of tables) {
    const stream = client.query(copyTo(`COPY ${q(t.name)} (${t.columns.map(q).join(", ")}) TO STDOUT`));
    await pipeline(stream, createGzip(), createWriteStream(join(working, `${t.name}.copy.gz`)));
    manifest.tables.push({ ...t, rows: stream.rowCount });
  }
  await client.query("COMMIT");
  await writeFile(join(working, "manifest.json"), JSON.stringify(manifest, null, 2));
  await rename(working, join(root, name));
  console.log(`Backup saved: ${join(root, name)} (${manifest.tables.reduce((s, t) => s + t.rows, 0)} rows)`);
  for (const old of expired(await readdir(root), Date.now(), Number(process.env.BACKUP_KEEP_DAYS || 30))) { await rm(join(root, old), { recursive: true }); console.log(`Removed old backup: ${old}`); }
} catch (e) {
  await rm(working, { recursive: true, force: true }).catch(() => {});
  console.error(`Backup failed: ${e.message}`);
  process.exitCode = 1;
} finally { await client.end(); }
