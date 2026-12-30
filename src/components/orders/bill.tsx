"use client";

import { Printer, Trash2 } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Button, Dialog, Loading } from "@/components/ui";
import { mergeLines } from "@/lib/bill";
import { api, newKey, refresh, useAction, useApi } from "@/lib/client";
import type { Detail } from "./order-dialog";
import { PayForm, useMethods, type PayLine } from "./pay";
import { showSlip, type Slip } from "./print";
import { canRemove, RemoveDialog } from "./remove";
import { SlipView } from "./slip";

export const itemsOf = (o: Detail) => mergeLines(o.items.filter((i) => !i.voidedAt).map((i) => ({
  id: i.id, ids: [i.id], name: i.productName, variant: i.variantName, addons: i.addons.map((a) => a.name), note: i.note, quantity: i.quantity, unitPrice: i.unitPrice + i.addonsPrice, lineTotal: i.lineTotal,
})));
/** An open table can be billed whatever step the kitchen has reached. */
export const canBill = (o: Detail, can: (p: "orders.complete" | "payments.take") => boolean) =>
  o.type === "DINE_IN" && ["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(o.status) && can("orders.complete") && (o.balance === 0 || can("payments.take"));

/** The end of a table's visit: check the items, take the money, print the slip and free the table. */
export function BillDialog({ id, onClose }: { id: string | null; onClose: (placed: boolean) => void }) {
  return id ? <Bill key={id} id={id} onClose={onClose} /> : null;
}

function Bill({ id, onClose }: { id: string; onClose: (placed: boolean) => void }) {
  const { money, can } = useSession();
  const { data: o, error } = useApi<Detail>(`/api/orders/${id}`, { keepPreviousData: false });
  const { data: pos } = useApi<{ autoPrint: string }>(can("pos.use") ? "/api/pos" : null);
  const methods = useMethods();
  const { busy, run } = useAction();
  const [payKey] = useState(newKey);
  const [removing, setRemoving] = useState<string[] | null>(null);
  const [done, setDone] = useState<{ change: number; slip: Slip | null } | null>(null);

  const finish = (payments: PayLine[]) => run(async () => {
    try { await api(`/api/orders/${id}/bill`, "POST", { payments, expectedTotal: o!.total, idempotencyKey: payKey }); }
    catch (e) { void refresh(`/api/orders/${id}`); throw e; }
    setDone({ change: payments.reduce((s, p) => s + (p.tendered ? Math.max(0, p.tendered - p.amount) : 0), 0), slip: can("receipts.customer") ? { orderId: id, kinds: ["customer", ...(pos?.autoPrint === "both" && can("receipts.admin") ? ["admin" as const] : [])] } : null });
    void refresh("/api/orders", "/api/pos", "/api/kitchen", "/api/dashboard");
  });

  const waiting = o ? o.items.filter((i) => !i.voidedAt && !i.preparedAt).reduce((n, i) => n + i.quantity, 0) : 0;
  return (
    <Dialog open onClose={() => onClose(!!done)} title={`Bill${o?.table ? `, table ${o.table.name}` : ""}`} description={o?.orderNumber ? `Order ${o.orderNumber}` : undefined}>
      {error ? <p className="py-8 text-center text-chilli">{error.message}</p> : !o ? <Loading /> : done ? (
        <div className="text-center">
          <p className="text-2xl font-extrabold">Order placed</p>
          <p className="num mt-1 text-ink-2">{money(o.total)}, table {o.table?.name} is free</p>
          {done.change > 0 && <p className="num mt-4 rounded-xl bg-leaf-soft py-3 text-2xl font-extrabold text-leaf">Give {money(done.change)} change</p>}
          <div className="mt-5 grid gap-2">
            {done.slip && <SlipView slip={done.slip} auto />}
            <Button variant="primary" size="lg" autoFocus onClick={() => onClose(true)}>Done</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <ul className="divide-y border-y">{itemsOf(o).map((i) => (
            <li key={i.id} className="flex items-start gap-3 py-2.5">
              <span className="num w-8 font-bold">{i.quantity}×</span>
              <span className="min-w-0 flex-1"><span className="font-semibold">{i.name}{i.variant && `, ${i.variant}`}</span>{i.addons.length > 0 && <span className="block text-sm text-ink-2">With {i.addons.join(", ")}</span>}{i.note && <span className="block text-sm text-amber">{i.note}</span>}<span className="num block text-sm text-ink-2">{money(i.unitPrice)} each</span></span>
              <span className="num font-semibold">{money(i.lineTotal)}</span>
              {canRemove(o, can) && <Button variant="ghost" size="iconSm" aria-label={`Remove ${i.name} from the bill`} title="Remove" onClick={() => setRemoving(i.ids)}><Trash2 className="size-4 text-chilli" /></Button>}
            </li>
          ))}</ul>
          <dl className="num space-y-1">
            {([["Subtotal", o.subtotal, o.total !== o.subtotal], ["Discount", -o.discountAmount, o.discountAmount > 0], ...o.charges.map((c) => [c.label, c.amount, true] as const), [`${o.taxName}${o.taxInclusive ? " (included)" : ""}`, o.taxAmount, o.taxAmount > 0]] as [string, number, boolean][])
              .filter(([, , show]) => show).map(([k, v], i) => <div key={i} className="flex justify-between text-ink-2"><dt>{k}</dt><dd>{money(v)}</dd></div>)}
            <div className="flex items-baseline justify-between"><dt className="font-bold">Total</dt><dd className="text-2xl font-extrabold">{money(o.total)}</dd></div>
            {o.paidTotal > 0 && <div className="flex justify-between text-ink-2"><dt>Already paid</dt><dd>{money(o.paidTotal)}</dd></div>}
          </dl>
          {waiting > 0 && <p className="rounded-lg bg-crust-soft p-3 text-sm text-amber">The kitchen has not marked {waiting} item{waiting === 1 ? "" : "s"} as ready. Check that everything was served.</p>}
          {can("receipts.customer") && <Button className="w-full" onClick={() => showSlip(id, ["customer"])}><Printer className="size-4" />Print bill only, keep table open</Button>}
          {!canBill(o, can) ? <p className="text-center text-ink-2">This order can no longer be billed here.</p>
            : o.balance === 0 ? <Button variant="primary" size="lg" className="w-full" busy={busy} onClick={() => void finish([])}>Place order and print slip</Button>
            : methods.length > 0 && <PayForm key={o.balance} due={o.balance} methods={methods} busy={busy} onPay={(l) => void finish(l)} full="Place order and print slip" />}
          <RemoveDialog o={o} ids={removing} onClose={() => setRemoving(null)} />
        </div>
      )}
    </Dialog>
  );
}
