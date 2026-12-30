import { NextResponse } from "next/server";
import { db, hasDatabase } from "@/server/db";

export const dynamic = "force-dynamic";
export async function GET() {
  if (!hasDatabase()) return NextResponse.json({ app: "ok", database: "not connected" });
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ app: "ok", database: "ok" });
  } catch {
    return NextResponse.json({ app: "ok", database: "unreachable" }, { status: 503 });
  }
}
