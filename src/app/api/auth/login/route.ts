import { NextResponse } from "next/server";
import { z } from "zod";
import { homeFor } from "@/lib/permissions";
import { COOKIE, login } from "@/server/auth";
import { publicRoute, rateLimit } from "@/server/http";

export const POST = publicRoute({ body: z.object({ username: z.string().min(1, "Enter your username").max(60), password: z.string().min(1, "Enter your password").max(200) }) }, async ({ body, ip, req }) => {
  // Accounts lock individually after repeated failures; this caps overall guessing.
  rateLimit(`login:${ip}`, ip === "direct" ? 120 : 30, 10 * 60_000);
  const { token, maxAge, actor } = await login(body.username, body.password, ip, req.headers.get("user-agent") ?? undefined);
  const res = NextResponse.json({ home: actor.mustChangePassword ? "/change-password" : homeFor(actor.permissions) });
  res.cookies.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.COOKIE_SECURE === "true", path: "/", maxAge });
  return res;
});
