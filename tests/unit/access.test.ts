import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLES, homeFor, SUPER_ADMIN } from "@/lib/permissions";
import { can, hashPassword, need, toActor, verifyPassword } from "@/server/auth";
import { hasDatabase, db } from "@/server/db";

const role = (key: string) => DEFAULT_ROLES.find((r) => r.key === key)!;
const actor = (key: string, permissions: string[] = role(key).permissions) =>
  toActor({ id: "u", name: "U", username: "u", mustChangePassword: false, role: { key, name: key, permissions: permissions.map((permissionKey) => ({ permissionKey })) } });
describe("roles", () => {
  it("gives the owner everything, whatever is stored", () => expect(ALL_PERMISSIONS.every((p) => can(actor(SUPER_ADMIN, []), p))).toBe(true));
  it("keeps cashiers away from refunds, costs, cancellations and settings", () => { for (const p of ["payments.refund", "costs.view", "orders.cancel", "settings.manage", "receipts.admin", "orders.discount_any"] as const) expect(can(actor("CASHIER"), p)).toBe(false); });
  it("keeps the kitchen to its own screen", () => { expect([...actor("KITCHEN").permissions].every((p) => p.startsWith("kitchen."))).toBe(true); });
  it("refuses with 403", () => expect(() => need(actor("KITCHEN"), "payments.take")).toThrow(expect.objectContaining({ status: 403 })));
  it("opens the right first page", () => expect(["SUPER_ADMIN", "MANAGER", "CASHIER", "KITCHEN"].map((k) => homeFor(actor(k).permissions))).toEqual(["/dashboard", "/dashboard", "/pos", "/kitchen"]));
});
describe("passwords", () => {
  it("are salted and checked", async () => {
    const [a, b] = await Promise.all([hashPassword("correct horse"), hashPassword("correct horse")]);
    expect(a).not.toBe(b); expect(a).not.toContain("correct");
    expect(await verifyPassword("correct horse", a)).toBe(true); expect(await verifyPassword("wrong", a)).toBe(false); expect(await verifyPassword("x", "broken")).toBe(false);
  });
});
it("says clearly when no database is connected", () => { const url = process.env.DATABASE_URL; process.env.DATABASE_URL = ""; try { expect(hasDatabase()).toBe(false); expect(() => db.order).toThrow(expect.objectContaining({ status: 503, code: "NO_DATABASE" })); } finally { process.env.DATABASE_URL = url; } });
