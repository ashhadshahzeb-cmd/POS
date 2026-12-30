import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { APPROVABLE, isPermission, PERMISSIONS, SUPER_ADMIN, ALL_PERMISSIONS, type Permission } from "@/lib/permissions";
import { audit } from "./audit";
import { db, type Tx } from "./db";
import { AppError, forbidden } from "./errors";

const scrypt = promisify(scryptCb) as (p: string, s: Buffer, l: number, o: object) => Promise<Buffer>;
const PARAMS = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
export const COOKIE = "pb_session";
const SESSION_HOURS = 16;
const MAX_FAILURES = 8;
const LOCK_MINUTES = 10;
const APPROVAL_MINUTES = 5;

export type Actor = {
  id: string; name: string; username: string; roleKey: string; roleName: string;
  permissions: ReadonlySet<string>; mustChangePassword: boolean; ip?: string;
  /** One-time manager approvals sent with this request, if any. */
  approvalTokens?: string[];
};

export const can = (a: Actor, p: Permission) => a.permissions.has(p);
export function need(a: Actor, p: Permission, message?: string) {
  if (!can(a, p)) throw forbidden(message);
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await scrypt(password, salt, 32, PARAMS)).toString("base64")}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split("$");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  return timingSafeEqual(await scrypt(password, Buffer.from(salt, "base64"), 32, PARAMS), expected);
}
export const sha = (t: string) => createHash("sha256").update(t).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
let decoy: Promise<string> | undefined;

const withRole = { role: { include: { permissions: true } } } as const;
type UserWithRole = {
  id: string; name: string; username: string; mustChangePassword: boolean;
  role: { key: string; name: string; permissions: { permissionKey: string }[] };
};

export function toActor(u: UserWithRole, ip?: string): Actor {
  // The owner's role always has everything, including permissions added by later versions.
  const permissions = new Set<string>(u.role.key === SUPER_ADMIN ? ALL_PERMISSIONS : u.role.permissions.map((p) => p.permissionKey));
  return { id: u.id, name: u.name, username: u.username, roleKey: u.role.key, roleName: u.role.name, permissions, mustChangePassword: u.mustChangePassword, ip };
}

async function checkCredentials(username: string, password: string, ip?: string) {
  const user = await db.user.findFirst({ where: { username: username.trim().toLowerCase(), deletedAt: null }, include: withRole });
  const locked = !!user?.lockedUntil && user.lockedUntil > new Date();
  // Always run the hash, so response time does not reveal which usernames exist.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await (decoy ??= hashPassword(newToken()))));
  if (locked) throw new AppError("Too many wrong passwords. Try again in a few minutes.", 429);
  if (!user || !ok || !user.isActive) {
    if (user && !ok) {
      const { failedLogins } = await db.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } } });
      if (failedLogins >= MAX_FAILURES)
        await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } });
      await db.auditLog.create({ data: { userId: user.id, action: "auth.failed", entity: "User", entityId: user.id, summary: `Wrong password for ${user.username}`, ip } });
    }
    throw new AppError("Wrong username or password.", 400, "BAD_LOGIN");
  }
  return user;
}

export async function login(username: string, password: string, ip?: string, userAgent?: string) {
  const user = await checkCredentials(username, password, ip);
  const token = newToken();
  await db.$transaction([
    db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
    db.session.create({ data: { tokenHash: sha(token), userId: user.id, ip, userAgent: userAgent?.slice(0, 200), expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000) } }),
    db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } }),
    db.auditLog.create({ data: { userId: user.id, action: "auth.login", entity: "User", entityId: user.id, summary: `${user.name} signed in`, ip } }),
  ]);
  return { token, maxAge: SESSION_HOURS * 3600, actor: toActor(user, ip) };
}

export async function actorFromToken(token: string | undefined, ip?: string): Promise<Actor | null> {
  if (!token) return null;
  const s = await db.session.findUnique({ where: { tokenHash: sha(token) }, include: { user: { include: withRole } } });
  if (!s || s.expiresAt < new Date() || !s.user.isActive || s.user.deletedAt) return null;
  return toActor(s.user, ip);
}
export const logout = (token: string) => db.session.deleteMany({ where: { tokenHash: sha(token) } });

/** A manager enters their own login on the cashier's screen to approve one action. */
export async function createApproval(requester: Actor, username: string, password: string, permission: string) {
  if (!isPermission(permission) || !APPROVABLE.includes(permission)) throw new AppError("This action cannot be approved this way.");
  const user = await checkCredentials(username, password, requester.ip);
  const approver = toActor(user);
  if (!can(approver, permission)) throw new AppError(`${approver.name} is not allowed to approve this.`, 400, "BAD_LOGIN");
  const token = newToken();
  await db.approvalToken.create({
    data: { tokenHash: sha(token), permissionKey: permission, approverId: approver.id, requestedById: requester.id, expiresAt: new Date(Date.now() + APPROVAL_MINUTES * 60_000) },
  });
  return { token, approver: approver.name };
}

/**
 * Checks a permission that a manager may approve on the spot. Uses up the approval inside the
 * caller's transaction, so a failed action does not waste it and a used one cannot be replayed.
 */
export async function needOrApproval(tx: Tx, a: Actor, p: Permission, what: string) {
  if (can(a, p)) return;
  for (const token of a.approvalTokens ?? []) {
    const tokenHash = sha(token);
    const used = await tx.approvalToken.updateMany({
      where: { tokenHash, permissionKey: p, requestedById: a.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (used.count === 1) {
      const t = await tx.approvalToken.findUniqueOrThrow({ where: { tokenHash }, include: { approver: true } });
      await audit(tx, a, "approval.used", "User", t.approverId, `${t.approver.name} approved for ${a.name}: ${what}`, { permission: p });
      return;
    }
  }
  throw new AppError(`Manager approval needed: ${what}.`, 403, "APPROVAL_REQUIRED", p);
}
export const permissionLabel = (p: Permission) => PERMISSIONS[p][1];
