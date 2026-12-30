import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppError } from "@/server/errors";
import { currentUser } from "@/server/page-auth";
import { receiptData, type ReceiptKind, type ReceiptView } from "@/server/receipts";
import { PrintJob } from "./print-job";
import { ReceiptPaper } from "./receipt";

export const metadata: Metadata = { title: "Receipt", robots: { index: false } };
const KINDS: ReceiptKind[] = ["customer", "admin", "kitchen"];

export default async function PrintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const kinds = KINDS.filter((k) => (q.kinds ?? "customer").split(",").includes(k));
  let views: ReceiptView[];
  try { views = await Promise.all(kinds.map((k) => receiptData(user, id, k, { latestOnly: q.added === "1" }))); }
  catch (e) {
    if (!(e instanceof AppError)) throw e;
    return <p style={{ padding: 24 }}>{e.message}</p>;
  }
  const size = q.size === "58" || q.size === "80" || q.size === "a4" ? q.size : views[0].layout.size;
  return (
    <PrintJob orderId={id} kinds={kinds} size={size} auto={q.auto === "1"} embed={q.embed === "1"} margin={views[0].layout.marginMm}>
      {views.map((v) => <ReceiptPaper key={v.kind} r={v} size={size} />)}
    </PrintJob>
  );
}
