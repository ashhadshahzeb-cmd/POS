"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { Wordmark } from "@/components/brand";
import { Loading } from "@/components/ui";
import { useApi } from "@/lib/client";
import { cn, timeOnly } from "@/lib/format";
import { money } from "@/lib/money";
import { TYPE_LABEL, type OrderStatus, type OrderType } from "@/lib/workflow";

type Track = {
  orderNumber: string; type: OrderType; status: OrderStatus; placedAt: string; estimatedReadyAt: string | null; subtotal: number; discountAmount: number; chargesTotal: number; taxAmount: number; taxName: string | null; taxInclusive: boolean; deliveryFee: number; total: number; balance: number;
  table: { name: string } | null; items: { id: string; productName: string; variantName: string | null; quantity: number; lineTotal: number; addons: { name: string }[] }[];
};
const STEPS: Record<OrderType, [OrderStatus[], string][]> = {
  DINE_IN: [[["PENDING"], "Order received"], [["ACCEPTED"], "Accepted by the kitchen"], [["PREPARING"], "Being prepared"], [["READY"], "Ready to serve"], [["COMPLETED"], "Completed"]],
  TAKEAWAY: [[["PENDING"], "Order received"], [["ACCEPTED"], "Accepted by the kitchen"], [["PREPARING"], "Being prepared"], [["READY"], "Ready to collect"], [["COMPLETED"], "Collected"]],
  DELIVERY: [[["PENDING"], "Order received"], [["ACCEPTED"], "Accepted by the kitchen"], [["PREPARING"], "Being prepared"], [["READY", "OUT_FOR_DELIVERY"], "Ready"], [["DELIVERED", "COMPLETED"], "Completed"]],
};
export function Tracker({ token }: { token: string }) {
  const { data: o, error } = useApi<Track>(`/api/public/orders/${encodeURIComponent(token)}`, { refreshInterval: (d?: Track) => (d && ["COMPLETED", "CANCELLED"].includes(d.status) ? 0 : 10_000) });
  const steps = o ? STEPS[o.type] : [], at = o ? steps.findIndex(([s]) => s.includes(o.status)) : -1;
  return (
    <div className="min-h-dvh">
      <header className="bg-chrome px-4 py-4 text-chrome-ink"><div className="mx-auto max-w-lg"><Wordmark /></div></header>
      <main className="mx-auto max-w-lg p-4">
        {error && !o ? <p className="py-12 text-center">{error.status === 404 ? "We could not find that order. Check the link." : error.message}</p> : !o ? <Loading /> : (
          <>
            <p className="mt-3 text-ink-2">{TYPE_LABEL[o.type]}{o.table && `, table ${o.table.name}`}, placed {timeOnly(o.placedAt)}</p>
            <h1 className="num wide text-4xl font-black">{o.orderNumber}</h1>
            {o.status === "CANCELLED" ? <p className="mt-4 rounded-xl bg-chilli-soft p-4 font-semibold text-chilli">This order was cancelled. Please call the restaurant if you have a question.</p> : (
              <>
                {at < 3 && o.estimatedReadyAt && <p className="mt-2 text-lg">Expected around <strong className="num">{timeOnly(o.estimatedReadyAt)}</strong></p>}
                <ol className="mt-5" aria-live="polite">{steps.map(([, label], i) => { const done = i < at || (i === at && i === steps.length - 1), here = i === at && !done; return (
                  <li key={label} aria-current={here ? "step" : undefined} className="flex gap-3"><span className="flex flex-col items-center"><span className={cn("grid size-8 place-items-center rounded-full border-2 bg-surface", done && "border-leaf bg-leaf text-bg", here && "border-crust bg-crust text-on-crust")}>{done ? <Check className="size-4" aria-hidden /> : <span className="size-2 rounded-full bg-current opacity-60" />}</span>{i < steps.length - 1 && <span className={cn("h-6 w-0.5 bg-line", i < at && "bg-leaf")} />}</span><span className={cn("pt-1", here ? "text-lg font-bold" : !done && "text-ink-2")}>{label}</span></li>); })}</ol>
              </>
            )}
            <section className="num mt-6 rounded-xl border bg-surface p-4">
              <ul className="space-y-2">{o.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span>{i.quantity} × {i.productName}{i.variantName && `, ${i.variantName}`}{i.addons.length > 0 && <span className="block text-sm text-ink-2">+ {i.addons.map((a) => a.name).join(", ")}</span>}</span><span>{money(i.lineTotal)}</span></li>)}</ul>
              <dl className="mt-3 space-y-1 border-t pt-3">{([["Discount", -o.discountAmount], ["Charges", o.chargesTotal], ["Delivery", o.deliveryFee], [`${o.taxName}${o.taxInclusive ? " (included)" : ""}`, o.taxAmount]] as [string, number][]).filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between text-ink-2"><dt>{k}</dt><dd>{money(v)}</dd></div>)}<div className="flex justify-between text-lg font-extrabold"><dt>Total</dt><dd>{money(o.total)}</dd></div>{o.status !== "CANCELLED" && <div className="flex justify-between"><dt>Left to pay</dt><dd>{money(o.balance)}</dd></div>}</dl>
            </section>
            <p className="mt-5 text-center text-sm text-ink-2">Keep this page open or save the link. It updates by itself.</p>
            <p className="mt-2 text-center"><Link href="/order" className="font-semibold underline underline-offset-2">Order something else</Link></p>
          </>
        )}
      </main>
    </div>
  );
}
