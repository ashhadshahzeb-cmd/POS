import { existsSync } from "node:fs";
import { db, hasDatabase } from "../src/server/db";

/** Runs a command-line task against the configured database and always closes the connection. */
export async function withDatabase(task: () => Promise<void>) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  if (!hasDatabase()) {
    console.error("DATABASE_URL is blank, so nothing was done. Set it in .env first (see README).");
    process.exitCode = 1;
    return;
  }
  try { await task(); }
  catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }
  finally { await db.$disconnect(); }
}
