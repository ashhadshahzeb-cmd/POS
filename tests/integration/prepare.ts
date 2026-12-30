import { execFileSync } from "node:child_process";
import pg from "pg";

/** Empties and rebuilds the test database. Does nothing, and connects to nothing, without TEST_DATABASE_URL. */
export default async function prepare() {
  const url = process.env.TEST_DATABASE_URL;
  // Unit tests must never reach a real database, whatever .env says.
  process.env.DATABASE_URL = url ?? "";
  process.env.DATABASE_URL_UNPOOLED = "";
  if (!url || process.argv.some((a) => a.includes("tests/unit"))) return;
  if (!/_test$/.test(new URL(url).pathname)) throw new Error("TEST_DATABASE_URL must name a database ending in _test, because the tests erase it.");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await c.end();
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url }, stdio: "inherit" });
}
