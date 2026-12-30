import { z } from "zod";
import { can } from "@/server/auth";
import { db } from "@/server/db";
import { AppError, forbidden } from "@/server/errors";
import { route } from "@/server/http";

const MAX = 4 * 1024 * 1024;
/** Trusts the file's own first bytes, not the name or type the browser claims. */
function sniff(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (b.toString("latin1", 0, 5) === "%PDF-") return "application/pdf";
  return null;
}
export const POST = route({ perm: ["menu.manage", "expenses.manage", "settings.manage"], query: z.object({ use: z.enum(["product", "logo", "expense"]) }) }, async ({ req, user, query }) => {
  const perm = { product: "menu.manage", logo: "settings.manage", expense: "expenses.manage" } as const;
  if (!can(user, perm[query.use])) throw forbidden();
  if (Number(req.headers.get("content-length") ?? 0) > MAX + 10_000) throw new AppError("The file is too large. The limit is 4 MB.", 413);
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new AppError("Choose a file.");
  if (file.size > MAX) throw new AppError("The file is too large. The limit is 4 MB.", 413);
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniff(data);
  if (!mime || (query.use !== "expense" && mime === "application/pdf")) throw new AppError(query.use === "expense" ? "Use a JPG, PNG, WebP or PDF file." : "Use a JPG, PNG or WebP image.");
  const m = await db.mediaFile.create({ data: { mime, size: data.length, data, isPublic: query.use !== "expense" }, select: { id: true } });
  return { id: m.id, mime };
});
