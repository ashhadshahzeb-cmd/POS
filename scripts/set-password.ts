import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { parseEnv } from "node:util";
import { audit } from "../src/server/audit";
import { hashPassword } from "../src/server/auth";
import { db } from "../src/server/db";
import { withDatabase } from "./env";

/** Usage: tsx scripts/set-password.ts <username> [settings file of another database]. The password is typed, never passed in. */
const [username = "admin", file] = process.argv.slice(2);
if (file) {
  const e = parseEnv(readFileSync(file, "utf8"));
  if (!e.DATABASE_URL) throw new Error("That file has no DATABASE_URL.");
  process.env.DATABASE_URL = e.DATABASE_URL;
}

await withDatabase(async () => {
  const user = await db.user.findUnique({ where: { username } });
  if (!user) throw new Error(`There is no user called "${username}".`);
  console.log(`New password for "${username}" on ${new URL(process.env.DATABASE_URL!).hostname}`);
  console.log("At least 8 characters. Nothing shows while you type.\n");
  const rl = createInterface({ input: process.stdin, output: new Writable({ write: (_c, _e, done) => done() }), terminal: process.stdin.isTTY });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (label: string) => { process.stdout.write(label); const v = (await lines.next()).value as string | undefined; process.stdout.write("\n"); return v ?? ""; };
  rl.on("SIGINT", () => { console.log("\nCancelled. Nothing was changed."); process.exit(1); });
  let password = "";
  for (;;) {
    password = await ask("New password: ");
    if (!password) throw new Error("Nothing was typed, so nothing was changed.");
    if (password.length < 8) { console.log("Too short. Use at least 8 characters.\n"); continue; }
    if (password.length > 200) { console.log("Too long.\n"); continue; }
    if (await ask("Type it again: ") === password) break;
    console.log("The two did not match. Try again.\n");
  }
  rl.close();
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false, failedLogins: 0, lockedUntil: null } });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await audit(tx, null, "staff.password_reset", "User", user.id, `Password of ${username} set from the command line`);
  });
  console.log("Done. Sign in with your new password.");
});
