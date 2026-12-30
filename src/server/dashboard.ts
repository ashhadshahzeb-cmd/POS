import { addDays, daysBetween } from "@/lib/dates";
import { profitOf } from "@/lib/profit";
import { OPEN_STATUSES } from "@/lib/workflow";
import { can, type Actor } from "./auth";
import { db } from "./db";
import { listInventory } from "./inventory";
import { getSettings, today } from "./settings";

const n = (v: unknown) => Number(v ?? 0);
const sold = (from: string, to: string) => ({ saleDate: { gte: from, lte: to }, status: { in: ["DELIVERED" as const, "COMPLETED" as const] } });

/** Sales by trading day. A sale counts on the day the order was delivered or completed. */
async function salesByDay(from: string, to: string) {
  const sales = await db.order.groupBy({ by: ["saleDate"], where: sold(from, to), _count: true, _sum: { total: true } });
  const s = new Map(sales.map((x) => [x.saleDate, x]));
  return Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
    const date = addDays(from, i), d = s.get(date);
    return { date, orders: d?._count ?? 0, total: d?._sum.total ?? 0 };
  });
}

async function financials(from: string, to: string) {
  const [sales, missing, refunds, waste, expenses] = await Promise.all([
    db.order.aggregate({ where: sold(from, to), _count: true, _sum: { taxAmount: true, total: true, costTotal: true } }),
    db.order.count({ where: { ...sold(from, to), costComplete: false } }),
    db.$queryRaw<{ amount: bigint; tax: number }[]>`
      SELECT COALESCE(SUM(r.amount), 0) AS amount,
             COALESCE(SUM(CASE WHEN o.total > 0 THEN r.amount::numeric * o."taxAmount" / o.total ELSE 0 END), 0)::float8 AS tax
      FROM "Refund" r JOIN "Order" o ON o.id = r."orderId"
      WHERE NOT r."isCorrection" AND r."businessDate" BETWEEN ${from} AND ${to}`,
    db.$queryRaw<{ value: number }[]>`
      SELECT COALESCE(SUM(-quantity * "unitCost"), 0)::float8 AS value FROM "StockMovement"
      WHERE type = 'WASTAGE' AND "businessDate" BETWEEN ${from} AND ${to}`,
    db.expense.aggregate({ where: { date: { gte: from, lte: to }, voidedAt: null }, _sum: { amount: true } }),
  ]);
  const base = {
    salesTotal: n(sales._sum.total), tax: n(sales._sum.taxAmount), refunds: n(refunds[0].amount), refundedTax: Math.round(n(refunds[0].tax)),
    cogs: n(sales._sum.costTotal), wastage: Math.round(n(waste[0].value)), expenses: n(expenses._sum.amount),
  };
  return { ...base, ...profitOf(base), orders: sales._count, ordersMissingCost: missing };
}

const productSales = (from: string, to: string) => db.$queryRaw<{ id: string; name: string; category: string; quantity: number; revenue: number; cost: number; missing: number }[]>`
  SELECT i."productId" AS id, MAX(i."productName") AS name, MAX(i."categoryName") AS category, SUM(i.quantity)::float8 AS quantity,
         SUM(i."lineTotal")::float8 AS revenue, COALESCE(SUM(i."unitCost"::bigint * i.quantity), 0)::float8 AS cost,
         COUNT(*) FILTER (WHERE i."unitCost" IS NULL)::float8 AS missing
  FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
  WHERE i."voidedAt" IS NULL AND o.status IN ('DELIVERED', 'COMPLETED') AND o."saleDate" BETWEEN ${from} AND ${to}
  GROUP BY i."productId" ORDER BY quantity DESC, revenue DESC`;

async function methodTotals(from: string, to: string) {
  const range = { businessDate: { gte: from, lte: to } };
  const [methods, paid, back] = await Promise.all([
    db.paymentMethod.findMany({ orderBy: { sortOrder: "asc" } }),
    db.payment.groupBy({ by: ["methodId"], where: range, _sum: { amount: true } }),
    db.refund.groupBy({ by: ["methodId"], where: range, _sum: { amount: true } }),
  ]);
  return methods.map((m) => {
    const received = paid.find((x) => x.methodId === m.id)?._sum.amount ?? 0, refunded = back.find((x) => x.methodId === m.id)?._sum.amount ?? 0;
    return { kind: m.kind, received, refunded, net: received - refunded };
  }).filter((m) => m.received || m.refunded);
}

export async function dashboard(actor: Actor) {
  const s = await getSettings();
  const day = today(s), cost = can(actor, "costs.view");
  const [f, counts, methods, products, trend, stock, inProgress] = await Promise.all([
    financials(day, day),
    db.order.groupBy({ by: ["status"], where: { OR: [{ businessDate: day }, { status: { in: [...OPEN_STATUSES] } }], placedAt: { not: null } }, _count: true }),
    methodTotals(day, day), productSales(day, day), salesByDay(addDays(day, -13), day), listInventory(),
    db.order.aggregate({ where: { status: { in: ["PENDING", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"] } }, _sum: { total: true }, _count: true }),
  ]);
  const of = (...st: string[]) => counts.filter((c) => st.includes(c.status)).reduce((x, c) => x + c._count, 0);
  return {
    day, orders: f.orders, sales: f.salesTotal, average: f.orders ? Math.round(f.salesTotal / f.orders) : 0, refunds: f.refunds, expenses: f.expenses,
    cash: methods.filter((m) => m.kind === "CASH").reduce((x, m) => x + m.net, 0), digital: methods.filter((m) => m.kind !== "CASH").reduce((x, m) => x + m.net, 0),
    inProgress: { count: inProgress._count, value: n(inProgress._sum.total) },
    counts: { pending: of("PENDING", "ACCEPTED"), preparing: of("PREPARING"), ready: of("READY", "OUT_FOR_DELIVERY"), completed: of("COMPLETED", "DELIVERED"), cancelled: of("CANCELLED") },
    profit: cost ? { gross: f.grossProfit, net: f.netProfit, missingCost: f.ordersMissingCost } : null,
    best: products.slice(0, 8).map((p) => ({ name: p.name, quantity: p.quantity, revenue: p.revenue })),
    trend: trend.map((t) => ({ date: t.date, total: t.total, orders: t.orders })),
    lowStock: can(actor, "inventory.view") ? stock.filter((i) => i.low).map((i) => ({ id: i.id, name: i.name, quantity: n(i.quantity), minLevel: n(i.minLevel), unit: i.unit })) : [],
  };
}
