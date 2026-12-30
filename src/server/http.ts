import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import type { Permission } from "@/lib/permissions";
import { actorFromToken, can, COOKIE, type Actor } from "./auth";
import { db, plain, Prisma } from "./db";
import { AppError, forbidden } from "./errors";

type Ctx<B, Q> = { req: NextRequest; user: Actor; ip: string; params: Record<string, string>; body: B; query: Q };
type Opts<B, Q> = {
  /** Any one of these is enough. Leave out only for actions every signed-in person may do. */
  perm?: Permission | Permission[];
  body?: ZodType<B>;
  query?: ZodType<Q>;
};

export const clientIp = (req: NextRequest) =>
  (process.env.TRUST_PROXY === "true" && req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()) || "direct";

/** Browsers always send Origin on cross-site writes, so a mismatch means another site is driving the request. */
function checkOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = (process.env.TRUST_PROXY === "true" && req.headers.get("x-forwarded-host")) || req.headers.get("host");
  let ok = false;
  try { ok = new URL(origin).host === host; } catch { /* malformed origin stays blocked */ }
  if (!ok) throw forbidden("Request blocked: wrong origin.");
}

const fail = (e: AppError) => NextResponse.json({ error: e.message, code: e.code, permission: e.permission }, { status: e.status });

async function run<B, Q>(
  req: NextRequest, params: Promise<Record<string, string>>, opts: Opts<B, Q>, auth: boolean,
  fn: (c: Ctx<B, Q>) => Promise<unknown>,
) {
  try {
    checkOrigin(req);
    const ip = clientIp(req);
    let user: Actor | null = null;
    if (auth) {
      user = await actorFromToken(req.cookies.get(COOKIE)?.value, ip);
      if (!user) throw new AppError("Please sign in again.", 401, "SIGNED_OUT");
      const perms = opts.perm ? [opts.perm].flat() : [];
      if (perms.length && !perms.some((p) => can(user!, p))) throw forbidden();
      if (perms.length && user.mustChangePassword) throw forbidden("Change your temporary password first.");
      user.approvalTokens = req.headers.get("x-approval")?.split(",").slice(0, 5);
    }
    const body = opts.body
      ? opts.body.parse(await req.json().catch(() => { throw new AppError("The request was not valid JSON."); }))
      : (undefined as B);
    const query = opts.query ? opts.query.parse(Object.fromEntries(req.nextUrl.searchParams)) : (undefined as Q);
    const out = await fn({ req, user: user!, ip, params: await params, body, query });
    return out instanceof Response ? out : NextResponse.json(plain(out ?? { ok: true }), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof AppError) return fail(e);
    if (e instanceof ZodError) {
      const i = e.issues[0];
      return NextResponse.json({ error: `${i.path.length ? `${i.path.join(".")}: ` : ""}${i.message}`, code: "INVALID" }, { status: 422 });
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") return fail(new AppError("That already exists.", 409, "DUPLICATE"));
      if (e.code === "P2025") return fail(new AppError("That record was not found.", 404));
      if (e.code === "P2003") return fail(new AppError("That refers to a record that does not exist.", 400));
    }
    const err = e instanceof Error ? e : new Error(String(e));
    console.error(`[${req.method} ${req.nextUrl.pathname}]`, err);
    await db.errorLog
      .create({ data: { message: err.message.slice(0, 1000), stack: err.stack?.slice(0, 5000), path: `${req.method} ${req.nextUrl.pathname}` } })
      .catch(() => {});
    return fail(new AppError("Something went wrong on the server. The error has been logged.", 500));
  }
}

type Next = { params: Promise<Record<string, string>> };
export const route = <B = undefined, Q = undefined>(opts: Opts<B, Q>, fn: (c: Ctx<B, Q>) => Promise<unknown>) =>
  (req: NextRequest, { params }: Next) => run(req, params, opts, true, fn);
export const publicRoute = <B = undefined, Q = undefined>(opts: Omit<Opts<B, Q>, "perm">, fn: (c: Omit<Ctx<B, Q>, "user">) => Promise<unknown>) =>
  (req: NextRequest, { params }: Next) => run(req, params, opts, false, fn);

const hits = new Map<string, number[]>();
/** Per-process limiter for public endpoints. */
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v[v.length - 1] < now - 3_600_000) hits.delete(k);
  const recent = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
  if (recent.length >= max) throw new AppError("Too many attempts. Please wait a few minutes and try again.", 429);
  recent.push(now);
  hits.set(key, recent);
}
