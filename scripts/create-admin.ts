import { randomBytes } from "node:crypto";
import { SUPER_ADMIN } from "../src/lib/permissions";
import { audit } from "../src/server/audit";
import { hashPassword } from "../src/server/auth";
import { db } from "../src/server/db";
import { withDatabase } from "./env";

const reset = process.argv.includes("--reset");
await withDatabase(async () => {
  const username = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const given = process.env.ADMIN_PASSWORD;
  if (given && given.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  const role = await db.role.findUnique({ where: { key: SUPER_ADMIN } });
  if (!role) throw new Error("Run `npm run db:seed` first; the roles do not exist yet.");
  const existing = await db.user.findUnique({ where: { username } });
  if (existing && !reset) throw new Error(`"${username}" already exists. To give it a new password, run: npm run admin:create -- --reset`);
  if (existing && existing.roleId !== role.id) throw new Error(`"${username}" is not a Super Admin. Set ADMIN_USERNAME to the owner's username.`);
  const password = given || randomBytes(9).toString("base64url");
  const data = { passwordHash: await hashPassword(password), mustChangePassword: true, isActive: true, failedLogins: 0, lockedUntil: null };
  await db.$transaction(async (tx) => {
    const u = existing
      ? await tx.user.update({ where: { id: existing.id }, data })
      : await tx.user.create({ data: { ...data, username, name: process.env.ADMIN_NAME || "Restaurant Owner", roleId: role.id } });
    if (existing) await tx.session.deleteMany({ where: { userId: u.id } });
    await audit(tx, null, existing ? "staff.password_reset" : "staff.added", "User", u.id, `Super Admin ${username} ${existing ? "password reset" : "created"} from the command line`);
  });
  console.log(`Super Admin "${username}" is ready.`);
  console.log(given ? "Use the password from ADMIN_PASSWORD, then remove it from .env." : `Temporary password (shown once): ${password}`);
  console.log("You will be asked to choose a new password when you first sign in.");
});
