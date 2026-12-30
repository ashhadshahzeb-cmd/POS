import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "@/generated/prisma/client";
import { noDatabase } from "./errors";

export { Prisma };
export type Tx = Prisma.TransactionClient;
type Client = PrismaClient;

const g = globalThis as unknown as { __prisma?: Client };

export const hasDatabase = () => !!process.env.DATABASE_URL;

function client(): Client {
  if (!hasDatabase()) throw noDatabase();
  return (g.__prisma ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: process.env.VERCEL ? 5 : 15 }),
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
  }));
}

/** Connects on first use, so the app can build and start with no database configured. */
export const db = new Proxy({} as Client, {
  get(_, prop) {
    const c = client();
    const v = Reflect.get(c, prop);
    return typeof v === "function" ? v.bind(c) : v;
  },
});

/** Locks an order row so two people cannot change the same order at once. */
export const lockOrder = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;

/** Turns Prisma Decimals and bigints into numbers so results can be sent as JSON. */
export type Plain<T> = T extends Prisma.Decimal | bigint ? number
  : T extends Date ? string
  : T extends (infer U)[] ? Plain<U>[]
  : T extends object ? { [K in keyof T]: Plain<T[K]> } : T;

export function plain<T>(v: T): Plain<T> {
  const walk = (x: unknown): unknown => {
    if (typeof x === "bigint") return Number(x);
    if (x === null || typeof x !== "object") return x;
    if (x instanceof Date) return x.toISOString();
    if (Array.isArray(x)) return x.map(walk);
    if (Prisma.Decimal.isDecimal(x)) return Number(x);
    return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)]));
  };
  return walk(v) as Plain<T>;
}
