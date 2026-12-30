// Checks a running app from the outside: pages load, and nothing private answers without signing in.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const base = (process.argv[2] || process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
let failed = 0, passed = 0;
const check = (ok, what) => { if (ok) passed++; else { failed++; console.error(`FAIL  ${what}`); } };
const call = (path, init) => fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(20_000), ...init });

const health = await (await call("/api/health")).json();
const offline = health.database === "not connected";
console.log(`App: ${health.app}. Database: ${health.database}.`);
for (const p of ["/login", "/order"]) {
  const r = await call(p), html = await r.text();
  check(r.status === 200 && html.includes("Pioneer"), `${p} should load (got ${r.status})`);
  check(r.headers.get("x-content-type-options") === "nosniff" && !r.headers.get("x-powered-by"), `${p} security headers`);
}
for (const p of ["dashboard", "pos", "orders", "kitchen", "menu", "inventory", "expenses", "customers", "settings", "activity", "print/x"]) {
  const r = await call(`/${p}`), body = await r.text();
  check((r.status >= 300 && r.status < 400 && r.headers.get("location")?.includes("/login")) || body.includes("/login"), `/${p} should send visitors to sign in (got ${r.status})`);
}
for (const p of ["delivery", "shifts", "reports", "staff", "purchases", "api/deliveries", "api/shifts", "api/reports/daily", "api/staff", "api/roles", "api/purchases", "api/suppliers"]) {
  const r = await call(`/${p}`);
  await r.body?.cancel();
  check(r.status === 404, `/${p} was removed and should answer 404 (got ${r.status})`);
}
// Every route file is read, so a new endpoint without a sign-in check is caught here.
const OPEN = ["auth/login", "auth/logout", "health", "public/menu", "public/orders", "public/orders/[token]", "media/[id]"];
const routes = (dir, at = "") => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? routes(join(dir, e.name), at ? `${at}/${e.name}` : e.name) : e.name === "route.ts" ? [[at, readFileSync(join(dir, e.name), "utf8")]] : []));
for (const [route, source] of routes("src/app/api")) {
  if (OPEN.includes(route)) continue;
  for (const [, method] of source.matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/g)) {
    const r = await call(`/api/${route.replace(/\[[^\]]+\]/g, "x")}`, { method, ...(method === "GET" ? {} : { headers: { "content-type": "application/json" }, body: "{}" }) });
    await r.body?.cancel();
    check(r.status === 401, `${method} /api/${route} should answer 401 without signing in (got ${r.status})`);
  }
}
const evil = await call("/api/auth/login", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: '{"username":"x","password":"x"}' });
check(evil.status === 403, `A request driven by another site should be blocked (got ${evil.status})`);
const menu = await call("/api/public/menu");
check(menu.status === (offline ? 503 : 200), `/api/public/menu should answer ${offline ? "503 until a database is connected" : 200} (got ${menu.status})`);
console.log(`${passed} checks passed, ${failed} failed.`);
process.exitCode = failed ? 1 : 0;
