import { z } from "zod";
import { db } from "@/server/db";
import { route } from "@/server/http";

export const GET = route({ perm: "audit.view", query: z.object({ q: z.string().max(80).optional(), tab: z.enum(["activity", "errors"]).default("activity"), page: z.coerce.number().int().min(1).default(1) }) }, async ({ query }) => {
  const page = { orderBy: { createdAt: "desc" as const }, skip: (query.page - 1) * 50, take: 50 };
  if (query.tab === "errors") return { errors: await db.errorLog.findMany(page), logs: [] };
  const q = query.q?.trim();
  const logs = await db.auditLog.findMany({
    ...page, include: { user: { select: { name: true } } },
    where: q ? { OR: [{ summary: { contains: q, mode: "insensitive" } }, { action: { contains: q, mode: "insensitive" } }, { user: { name: { contains: q, mode: "insensitive" } } }] } : {},
  });
  return { logs, errors: [] };
});
