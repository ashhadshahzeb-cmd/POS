import { z } from "zod";
import { db } from "@/server/db";
import { route } from "@/server/http";

/** With `phone`, finds one caller for the POS. With `q`, searches the customer list. */
export const GET = route({ perm: ["pos.use", "customers.view"], query: z.object({ phone: z.string().max(20).optional(), q: z.string().max(60).optional() }) }, async ({ query, user }) => {
  if (query.phone) return db.customer.findUnique({ where: { phone: query.phone.replace(/[\s-]/g, "") }, select: { name: true, phone: true } }).then((customer) => ({ customer }));
  if (!user.permissions.has("customers.view")) return { customers: [] };
  const q = query.q?.trim();
  const customers = await db.customer.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] } : {}, orderBy: { updatedAt: "desc" }, take: 100,
    include: { orders: { where: { status: { in: ["DELIVERED", "COMPLETED"] } }, select: { total: true, refundedTotal: true, placedAt: true } } },
  });
  return { customers: customers.map(({ orders, ...c }) => ({ ...c, orders: orders.length, spent: orders.reduce((s, o) => s + o.total - o.refundedTotal, 0), lastOrder: orders.map((o) => o.placedAt!).sort((a, b) => +b - +a)[0] ?? null })) };
});
