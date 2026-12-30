import { NextResponse } from "next/server";
import { COOKIE, logout } from "@/server/auth";
import { hasDatabase } from "@/server/db";
import { publicRoute } from "@/server/http";

export const POST = publicRoute({}, async ({ req }) => {
  const token = req.cookies.get(COOKIE)?.value;
  if (token && hasDatabase()) await logout(token);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(COOKIE);
  return res;
});
