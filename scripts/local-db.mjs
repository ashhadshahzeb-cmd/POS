// Runs a real PostgreSQL server for this computer, with no separate install.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

// Kept outside the project folder: cloud-sync tools such as OneDrive corrupt live database files.
const databaseDir = process.env.LOCAL_DB_DIR || join(homedir(), ".pioneer-broast", "pgdata");
const port = Number(process.env.LOCAL_DB_PORT || 54329);
const pg = new EmbeddedPostgres({
  databaseDir, port, user: "pioneer", password: "pioneer", authMethod: "scram-sha-256", persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-c", "listen_addresses=localhost"],
  onLog: () => {}, onError: (e) => console.error(String(e).trim()),
});
if (!existsSync(join(databaseDir, "PG_VERSION"))) { console.log("Setting up the local database for the first time..."); await pg.initialise(); }
await pg.start();
const client = pg.getPgClient();
await client.connect();
const have = new Set((await client.query("SELECT datname FROM pg_database")).rows.map((r) => r.datname));
await client.end();
for (const name of ["pioneer", "pioneer_test"]) if (!have.has(name)) await pg.createDatabase(name);
console.log(`PostgreSQL is running on localhost:${port}. Data folder: ${databaseDir}`);
console.log("Keep this window open while you use the app. Press Ctrl+C to stop.");
let stopping = false;
const stop = async () => { if (stopping) return; stopping = true; await pg.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 60_000);
