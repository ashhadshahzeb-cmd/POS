import { actorFromToken, can, COOKIE } from "@/server/auth";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { publicRoute } from "@/server/http";

export const GET = publicRoute({}, async ({ params, req }) => {
  const m = await db.mediaFile.findUnique({ where: { id: params.id } });
  if (!m) throw notFound("File");
  if (!m.isPublic) {
    const user = await actorFromToken(req.cookies.get(COOKIE)?.value);
    if (!user || !can(user, "expenses.manage")) throw notFound("File");
  }
  return new Response(new Uint8Array(m.data), {
    headers: { "Content-Type": m.mime, "Content-Length": String(m.size), "Cache-Control": m.isPublic ? "public, max-age=31536000, immutable" : "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox" },
  });
});
