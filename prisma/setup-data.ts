import { ALL_PERMISSIONS, DEFAULT_ROLES, PERMISSIONS, SUPER_ADMIN } from "../src/lib/permissions";
import { db } from "../src/server/db";
import { EXPENSE_CATEGORIES, MENU, METHODS, slugOf } from "./menu-data";

/**
 * Creates what a new restaurant needs before its first order. Safe to run again after an update:
 * it adds what is missing and never resets prices, names or role permissions changed in the app.
 * It creates no staff, customers, orders or sales.
 */
export async function setupData() {
  const known = new Set((await db.permission.findMany()).map((p) => p.key));
  for (const key of ALL_PERMISSIONS) {
    const [group, label] = PERMISSIONS[key];
    await db.permission.upsert({ where: { key }, create: { key, group, label }, update: { group, label } });
  }
  for (const r of DEFAULT_ROLES) {
    const existing = await db.role.findUnique({ where: { key: r.key } });
    const role = existing ?? (await db.role.create({ data: { key: r.key, name: r.name, description: r.description, isSystem: true } }));
    // Existing roles only gain permissions that did not exist before this version.
    const add = r.key === SUPER_ADMIN || !existing ? r.permissions : r.permissions.filter((p) => !known.has(p));
    await db.rolePermission.createMany({ data: add.map((permissionKey) => ({ roleId: role.id, permissionKey })), skipDuplicates: true });
  }
  for (const [i, m] of METHODS.entries()) await db.paymentMethod.upsert({ where: { key: m.key }, create: { ...m, sortOrder: i + 1 }, update: {} });
  if (!(await db.expenseCategory.count())) await db.expenseCategory.createMany({ data: EXPENSE_CATEGORIES.map((name) => ({ name })) });
  if (!(await db.diningTable.count())) await db.diningTable.createMany({ data: Array.from({ length: 10 }, (_, i) => ({ name: `T${i + 1}`, seats: 4, sortOrder: i + 1 })) });
  if (!(await db.category.count()))
    await db.$transaction(async (tx) => {
      for (const [ci, c] of MENU.entries())
        await tx.category.create({
          data: {
            name: c.name, slug: slugOf(c.name), color: c.color, sortOrder: ci + 1,
            products: { create: c.products.map((p, pi) => ({
              name: p.name, slug: slugOf(p.name), sortOrder: pi + 1,
              variants: { create: p.variants.map(([name, rupees], vi) => ({ name, price: rupees * 100, sortOrder: vi })) },
            })) },
          },
        });
    });
}
