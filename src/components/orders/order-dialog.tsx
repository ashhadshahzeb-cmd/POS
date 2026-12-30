"use client";

import { Ban, Flag, Minus, PencilLine, Plus, Printer, ReceiptText, RotateCcw, Undo2, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useSession } from "@/components/session";
import { PayTag, StatusTag, TypeMark, type PayStatus } from "@/components/status";
import { Button, Dialog, Field, Input, Loading, MoneyInput, NumberInput, Select, Tabs, Tag, Toggle } from "@/components/ui";
import { api, newKey, refresh, useAction, useApi } from "@/lib/client";
import { cn, dateTime, timeOnly } from "@/lib/format";
import { kitchenNext, type OrderStatus, type OrderType } from "@/lib/workflow";
import { BillDialog, canBill } from "./bill";
import { PayDialog, useMethods } from "./pay";
import { showSlip } from "./print";
import { RemoveDialog } from "./remove";

type Who = { name: string } | null;
type Item = { id: string; productName: string; variantName: string | null; quantity: number; unitPrice: number; addonsPrice: number; lineTotal: number; unitCost?: number | null; note: string | null; round: number; preparedAt: string | null; voidedAt: string | null; voidReason: string | null; addons: { id: string; name: string }[] };
export type Detail = {
  id: string; orderNumber: string | null; receiptNumber: string | null; source: "POS" | "ONLINE"; type: OrderType; status: OrderStatus; paymentStatus: PayStatus; isPriority: boolean;
  table: { id: string; name: string } | null; tableId: string | null; customerName: string | null; customerPhone: string | null; deliveryAddress: string | null; deliveryArea: string | null; notes: string | null; internalNotes: string | null;
  discountType: "PERCENT" | "FIXED" | null; discountValue: number; discountReason: string | null; subtotal: number; discountAmount: number; taxName: string | null; taxInclusive: boolean; taxAmount: number; deliveryFee: number; total: number; paidTotal: number; refundedTotal: number; balance: number;
  saleDate: string | null; placedAt: string; cancelReason: string | null; cashier: Who; items: Item[]; charges: { id: string; label: string; amount: number }[];
  history: { id: string; toStatus: OrderStatus; note: string | null; user: Who; createdAt: string }[];
  payments: { id: string; amount: number; tendered: number | null; changeGiven: number; reference: string | null; method: { name: string }; user: Who; createdAt: string }[];
  refunds: { id: string; amount: number; reason: string; method: { name: string }; user: Who; createdAt: string }[];
  receipts: { id: string; kind: string; size: string; printedBy: Who; createdAt: string }[]; activity: { id: string; summary: string; user: Who; createdAt: string }[]; cost: { total: number; complete: boolean } | null;
};
type Panel = null | "bill" | "pay" | "cancel" | "refund" | "edit" | { void: Item };

const changed = () => refresh("/api/orders", "/api/pos", "/api/kitchen", "/api/dashboard");

export function OrderDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: o, error } = useApi<Detail>(id ? `/api/orders/${id}` : null, { keepPreviousData: false });
  return (
    <Dialog open={!!id} onClose={onClose} size="xl" title={o ? `Order ${o.orderNumber}` : "Order"} description={o && <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><TypeMark type={o.type} table={o.table?.name} /><span>{dateTime(o.placedAt)}</span><span>{o.source === "ONLINE" ? "Online order" : o.cashier?.name}</span></span>}>
      {error ? <p className="py-8 text-center text-chilli">{error.message}</p> : o ? <Body o={o} onClose={onClose} /> : <Loading />}
    </Dialog>
  );
}

const Line = ({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) => <div className={cn("flex justify-between gap-4", strong && "border-t pt-2 text-lg font-extrabold")}><dt className={strong ? "" : "text-ink-2"}>{label}</dt><dd>{children}</dd></div>;

function Body({ o, onClose }: { o: Detail; onClose: () => void }) {
  const { can, money, currency } = useSession();
  const [panel, setPanel] = useState<Panel>(null);
  const [tab, setTab] = useState<"payments" | "progress" | "activity">("payments");
  const { busy, run } = useAction();
  const methods = useMethods();
  const [payKey, setPayKey] = useState(newKey);
  const open = !["COMPLETED", "CANCELLED"].includes(o.status), editable = ["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(o.status);
  const act = async (fn: () => Promise<unknown>, done: string) => { const ok = (await run(async () => { await fn(); return true; }, done)) ?? false; if (ok) { await changed(); setPanel(null); } return ok; };
  const next = kitchenNext(o.status), billable = canBill(o, can);
  const nextLabel = { ACCEPTED: "Accept order", PREPARING: "Start preparing", READY: "Mark ready" } as Record<string, string>;
  const canNext = next && (can("kitchen.update") || (next === "ACCEPTED" && can("pos.use")));
  const refundable = o.saleDate ? o.paidTotal - o.refundedTotal : o.paidTotal;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-2"><StatusTag status={o.status} /><PayTag status={o.paymentStatus} />{o.isPriority && <Tag tone="chilli"><Flag className="size-3.5" aria-hidden />Priority</Tag>}</div>
        {o.cancelReason && <p className="mb-4 rounded-lg bg-chilli-soft p-3 text-chilli">Cancelled: {o.cancelReason}</p>}
        <ul className="divide-y border-y">
          {o.items.map((i) => (
            <li key={i.id} className={cn("flex items-start gap-3 py-3", i.voidedAt && "text-ink-2 line-through")}>
              <span className="num w-8 font-bold">{i.quantity}×</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{i.productName}{i.variantName && `, ${i.variantName}`}</span>
                {i.addons.length > 0 && <span className="block text-sm text-ink-2">With {i.addons.map((a) => a.name).join(", ")}</span>}
                {i.note && <span className="block text-sm text-amber">{i.note}</span>}
                {i.round > 1 && !i.voidedAt && <span className="block text-sm text-ink-2">Added later</span>}
                {i.voidedAt && <span className="block text-sm no-underline">Removed: {i.voidReason}</span>}
              </span>
              <span className="num text-right">{money(i.lineTotal)}<span className="block text-sm text-ink-2">{money(i.unitPrice + i.addonsPrice)} each</span></span>
              {editable && !i.voidedAt && can("orders.edit") && <Button variant="ghost" size="iconSm" aria-label={`Remove ${i.productName}`} onClick={() => setPanel({ void: i })}><Minus className="size-4" /></Button>}
            </li>
          ))}
        </ul>
        {editable && can("orders.edit") && can("pos.use") && <Link href={`/pos?add=${o.id}`} onClick={onClose} className="mt-3 inline-flex h-11 items-center gap-2 rounded-lg border bg-surface px-4 font-semibold hover:bg-raised"><Plus className="size-4" />Add items</Link>}

        <dl className="mt-5 grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
          {([["Customer", o.customerName], ["Phone", o.customerPhone], ["Address", [o.deliveryAddress, o.deliveryArea].filter(Boolean).join(", ")], ["Order instructions", o.notes], ["Internal notes", o.internalNotes]] as [string, string | null | undefined][])
            .filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-sm text-ink-2">{k}</dt><dd className="break-words">{v}</dd></div>)}
        </dl>

        <Tabs className="mt-6" value={tab} onChange={setTab} options={[{ value: "payments", label: "Payments" }, { value: "progress", label: "Progress" }, ...(can("orders.view_all") ? [{ value: "activity" as const, label: "Activity" }] : [])]} />
        <ul className="mt-2 divide-y text-[15px]">
          {tab === "payments" && (o.payments.length + o.refunds.length === 0 ? <li className="py-4 text-ink-2">No payments yet.</li> : <>
            {o.payments.map((p) => <li key={p.id} className="flex justify-between gap-3 py-2.5"><span>{p.method.name}{p.reference && ` (${p.reference})`}<span className="block text-sm text-ink-2">{dateTime(p.createdAt)}, {p.user?.name}{p.changeGiven > 0 && `, change ${money(p.changeGiven)}`}</span></span><span className="num font-semibold">{money(p.amount)}</span></li>)}
            {o.refunds.map((r) => <li key={r.id} className="flex justify-between gap-3 py-2.5"><span>Refund by {r.method.name}<span className="block text-sm text-ink-2">{dateTime(r.createdAt)}, {r.user?.name}. {r.reason}</span></span><span className="num font-semibold text-chilli">{money(-r.amount)}</span></li>)}
          </>)}
          {tab === "progress" && o.history.map((h) => <li key={h.id} className="flex items-center justify-between gap-3 py-2.5"><span className="flex flex-wrap items-center gap-2"><StatusTag status={h.toStatus} />{h.note && <span className="text-ink-2">{h.note}</span>}</span><span className="text-right text-sm text-ink-2">{timeOnly(h.createdAt)}<span className="block">{h.user?.name}</span></span></li>)}
          {tab === "activity" && <>
            {o.activity.map((a) => <li key={a.id} className="flex justify-between gap-3 py-2.5"><span>{a.summary}</span><span className="text-right text-sm text-ink-2">{dateTime(a.createdAt)}<span className="block">{a.user?.name ?? "Customer"}</span></span></li>)}
            {o.receipts.map((r) => <li key={r.id} className="flex justify-between gap-3 py-2.5"><span>{r.kind.charAt(0) + r.kind.slice(1).toLowerCase()} receipt printed</span><span className="text-right text-sm text-ink-2">{dateTime(r.createdAt)}<span className="block">{r.printedBy?.name}</span></span></li>)}
          </>}
        </ul>
      </div>

      <div className="space-y-4">
        <dl className="num space-y-1.5 rounded-xl border bg-raised p-4">
          <Line label="Subtotal">{money(o.subtotal)}</Line>
          {o.discountAmount > 0 && <Line label={`Discount${o.discountReason ? ` (${o.discountReason})` : ""}`}>{money(-o.discountAmount)}</Line>}
          {o.charges.map((c) => <Line key={c.id} label={c.label}>{money(c.amount)}</Line>)}
          {o.deliveryFee > 0 && <Line label="Delivery">{money(o.deliveryFee)}</Line>}
          {o.taxAmount > 0 && <Line label={`${o.taxName}${o.taxInclusive ? " (included)" : ""}`}>{money(o.taxAmount)}</Line>}
          <Line label="Total" strong>{money(o.total)}</Line>
          <Line label="Paid">{money(o.paidTotal)}</Line>
          {o.refundedTotal > 0 && <Line label="Refunded">{money(-o.refundedTotal)}</Line>}
          {o.balance > 0 && <div className="flex justify-between font-bold text-chilli"><dt>Balance due</dt><dd>{money(o.balance)}</dd></div>}
          {o.cost && <div className="mt-2 border-t pt-2 text-sm"><Line label="Food cost">{o.cost.complete ? money(o.cost.total) : "Incomplete"}</Line>{o.cost.complete && <Line label="Profit before expenses">{money(o.total - o.taxAmount - o.refundedTotal - o.cost.total)}</Line>}</div>}
        </dl>
        <div className="grid gap-2">
          {billable && <Button variant="primary" size="lg" onClick={() => setPanel("bill")}><ReceiptText className="size-5" />Bill and place order</Button>}
          {o.balance > 0 && can("payments.take") && <Button variant={billable ? "outline" : "primary"} size={billable ? undefined : "lg"} onClick={() => setPanel("pay")}><Wallet className="size-5" />Take payment</Button>}
          {canNext && <Button variant={o.balance > 0 || billable ? "outline" : "primary"} busy={busy} onClick={() => void act(() => api(`/api/orders/${o.id}/status`, "POST", { status: next }), "Order updated")}>{nextLabel[next]}</Button>}
          {!billable && can("orders.complete") && ["READY", "OUT_FOR_DELIVERY", "DELIVERED"].includes(o.status) && (
            <Button variant={o.balance > 0 ? "outline" : "primary"} busy={busy} onClick={() => void act(() => api(`/api/orders/${o.id}/status`, "POST", { status: "COMPLETED" }), "Order completed")}>{o.type === "DINE_IN" ? "Close table" : o.type === "TAKEAWAY" ? "Mark collected" : "Complete order"}</Button>
          )}
        </div>
        <div className="grid gap-2 border-t pt-4">
          <p className="flex items-center gap-2 text-sm font-semibold"><Printer className="size-4" aria-hidden />Print</p>
          <div className="grid grid-cols-2 gap-2">
            {can("receipts.customer") && <Button size="sm" onClick={() => showSlip(o.id, ["customer"])}>Customer</Button>}
            {can("receipts.admin") && <Button size="sm" onClick={() => showSlip(o.id, ["admin"])}>Admin</Button>}
            {can("receipts.customer") && can("receipts.admin") && <Button size="sm" onClick={() => showSlip(o.id, ["customer", "admin"])}>Both</Button>}
            <Button size="sm" onClick={() => showSlip(o.id, ["kitchen"])}>Kitchen ticket</Button>
          </div>
        </div>
        {can("orders.edit") && (
          <div className="grid gap-2 border-t pt-4">
            {open && <Button size="sm" onClick={() => setPanel("edit")}><PencilLine className="size-4" />Edit details</Button>}
            {refundable > 0 && o.status !== "CANCELLED" && <Button size="sm" variant="danger" onClick={() => setPanel("refund")}><Undo2 className="size-4" />Refund</Button>}
            {open && o.status !== "DELIVERED" && <Button size="sm" variant="danger" onClick={() => setPanel("cancel")}><Ban className="size-4" />Cancel order</Button>}
          </div>
        )}
      </div>

      <BillDialog id={panel === "bill" ? o.id : null} onClose={(placed) => { setPanel(null); if (placed) onClose(); }} />
      <PayDialog open={panel === "pay"} onClose={() => setPanel(null)} due={o.balance} methods={methods} busy={busy}
        onPay={(payments) => void act(() => api(`/api/orders/${o.id}/payments`, "POST", { payments, idempotencyKey: payKey }), "Payment recorded").then((ok) => { if (ok) setPayKey(newKey()); })} />
      <RemoveDialog o={o} ids={typeof panel === "object" && panel ? [panel.void.id] : null} onClose={() => setPanel(null)} />
      <Dialog open={panel === "cancel"} onClose={() => setPanel(null)} title={`Cancel order ${o.orderNumber}`} size="sm">{panel === "cancel" && <CancelForm o={o} methods={methods} busy={busy} onSave={(b) => void act(() => api(`/api/orders/${o.id}/cancel`, "POST", b), "Order cancelled")} />}</Dialog>
      <Dialog open={panel === "refund"} onClose={() => setPanel(null)} title="Refund" description={`Up to ${money(refundable)} can be returned.`} size="sm">{panel === "refund" && <RefundForm max={refundable} methods={methods} busy={busy} currency={currency} onSave={(b) => void act(() => api(`/api/orders/${o.id}/refund`, "POST", b), "Refund recorded")} />}</Dialog>
      <Dialog open={panel === "edit"} onClose={() => setPanel(null)} title="Edit details">{panel === "edit" && <EditForm o={o} busy={busy} onSave={(b) => void act(() => api(`/api/orders/${o.id}`, "PATCH", b), "Order updated")} />}</Dialog>
    </div>
  );
}

function CancelForm({ o, methods, busy, onSave }: { o: Detail; methods: { id: string; name: string }[]; busy: boolean; onSave: (b: object) => void }) {
  const { money } = useSession();
  const cooking = ["PREPARING", "READY", "OUT_FOR_DELIVERY"].includes(o.status);
  const [f, setF] = useState({ reason: "", waste: cooking, refundMethodId: "" });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave({ reason: f.reason, stock: f.waste ? "WASTE" : "RESTOCK", refundMethodId: f.refundMethodId || null }); }}>
      <Field label="Reason"><Input required minLength={3} autoFocus value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      {o.paidTotal > 0 && <Field label={`Return ${money(o.paidTotal)} by`}><Select required value={f.refundMethodId} onChange={(e) => setF({ ...f, refundMethodId: e.target.value })}><option value="">Choose a method</option>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>}
      <Toggle label="Food was already made" hint="Records the ingredients as wastage" checked={f.waste} onChange={(waste) => setF({ ...f, waste })} />
      <Button type="submit" variant="danger" size="lg" className="w-full" busy={busy}>Cancel order</Button>
    </form>
  );
}
function RefundForm({ max, methods, busy, currency, onSave }: { max: number; methods: { id: string; name: string }[]; busy: boolean; currency: string; onSave: (b: object) => void }) {
  const [f, setF] = useState<{ amount: number | null; methodId: string; reason: string }>({ amount: max, methodId: methods[0]?.id ?? "", reason: "" });
  const [idempotencyKey] = useState(newKey);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave({ ...f, idempotencyKey }); }}>
      <Field label="Amount" error={(f.amount ?? 0) > max ? "More than the customer has paid" : null}><MoneyInput required prefix={currency} value={f.amount} onChange={(amount) => setF({ ...f, amount })} /></Field>
      <Field label="Return by"><Select value={f.methodId} onChange={(e) => setF({ ...f, methodId: e.target.value })}>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
      <Field label="Reason"><Input required minLength={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      <p className="text-sm text-ink-2">This records the refund. Card, bank and wallet refunds must also be sent from that service.</p>
      <Button type="submit" variant="danger" size="lg" className="w-full" busy={busy} disabled={!f.amount || f.amount > max}><RotateCcw className="size-5" />Record refund</Button>
    </form>
  );
}

function EditForm({ o, busy, onSave }: { o: Detail; busy: boolean; onSave: (b: object) => void }) {
  const { data: pos } = useApi<{ tables: { id: string; name: string; orders: { id: string }[] }[] }>(o.type === "DINE_IN" ? "/api/pos" : null);
  const start = {
    customerName: o.customerName ?? "", customerPhone: o.customerPhone ?? "",
    notes: o.notes ?? "", internalNotes: o.internalNotes ?? "", isPriority: o.isPriority, tableId: o.tableId ?? "",
  };
  const [f, setF] = useState(start);
  const [d, setD] = useState({ type: o.discountType ?? ("PERCENT" as const), value: (o.discountType ? o.discountValue : null) as number | null, reason: o.discountReason ?? "" });
  const [ch, setCh] = useState<{ label: string; amount: number | null }[]>(o.charges.map((c) => ({ label: c.label, amount: c.amount })));
  const text = (k: "customerName" | "customerPhone" | "notes" | "internalNotes", label: string) => <Field label={label}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      // Send only what changed, so an untouched discount never asks for approval again.
      const out: Record<string, unknown> = Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== start[k as keyof typeof start] && !(k === "tableId" && !v)));
      const was = o.discountType ? { type: o.discountType, value: o.discountValue, reason: o.discountReason ?? "" } : null, now = d.value ? { ...d, value: d.value } : null;
      if (JSON.stringify(was) !== JSON.stringify(now)) out.discount = now;
      const charges = ch.filter((c) => c.label.trim() && c.amount);
      if (JSON.stringify(charges) !== JSON.stringify(o.charges.map((c) => ({ label: c.label, amount: c.amount })))) out.charges = charges;
      onSave(out);
    }}>
      {o.type === "DINE_IN" && <Field label="Table"><Select value={f.tableId} onChange={(e) => setF({ ...f, tableId: e.target.value })}>{pos?.tables.map((t) => <option key={t.id} value={t.id} disabled={t.orders.some((x) => x.id !== o.id)}>{t.name}{t.orders.some((x) => x.id !== o.id) ? " (in use)" : ""}</option>)}</Select></Field>}
      <div className="grid gap-4 sm:grid-cols-2">{text("customerName", "Customer name")}{text("customerPhone", "Phone")}</div>
      {text("notes", "Instructions for the kitchen")}{text("internalNotes", "Internal notes")}
      <DiscountFields value={d} onChange={setD} />
      <ChargeFields value={ch} onChange={setCh} />
      <Toggle label="Priority order" checked={f.isPriority} onChange={(isPriority) => setF({ ...f, isPriority })} />
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Save changes</Button>
    </form>
  );
}

export type DiscountDraft = { type: "PERCENT" | "FIXED"; value: number | null; reason: string };
export function DiscountFields({ value: d, onChange }: { value: DiscountDraft; onChange: (d: DiscountDraft) => void }) {
  const { currency } = useSession();
  return (
    <fieldset className="grid gap-3 sm:grid-cols-[150px_130px_1fr]">
      <Field label="Discount"><Select value={d.type} onChange={(e) => onChange({ ...d, type: e.target.value as "PERCENT", value: null })}><option value="PERCENT">Percent</option><option value="FIXED">Amount</option></Select></Field>
      <Field label={d.type === "PERCENT" ? "Percent" : "Amount"}>{d.type === "PERCENT" ? <NumberInput value={d.value === null ? null : d.value / 100} onChange={(n) => onChange({ ...d, value: n === null ? null : Math.min(10_000, Math.round(n * 100)) })} placeholder="0" /> : <MoneyInput prefix={currency} value={d.value} onChange={(value) => onChange({ ...d, value })} />}</Field>
      <Field label="Reason"><Input value={d.reason} maxLength={140} onChange={(e) => onChange({ ...d, reason: e.target.value })} /></Field>
    </fieldset>
  );
}
export function ChargeFields({ value, onChange }: { value: { label: string; amount: number | null }[]; onChange: (c: { label: string; amount: number | null }[]) => void }) {
  const { currency } = useSession();
  return (
    <div className="space-y-2">
      {value.map((c, i) => (
        <div key={i} className="flex items-end gap-2">
          <Field label="Charge" className="flex-1"><Input value={c.label} maxLength={40} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></Field>
          <Field label="Amount" className="w-36"><MoneyInput prefix={currency} value={c.amount} onChange={(amount) => onChange(value.map((x, j) => (j === i ? { ...x, amount } : x)))} /></Field>
          <Button variant="ghost" size="icon" aria-label="Remove charge" onClick={() => onChange(value.filter((_, j) => j !== i))}><Minus className="size-4" /></Button>
        </div>
      ))}
      <Button size="sm" onClick={() => onChange([...value, { label: "", amount: null }])}><Plus className="size-4" />Add a charge</Button>
    </div>
  );
}
