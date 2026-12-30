"use client";

import { Paperclip, Plus } from "lucide-react";
import { useState } from "react";
import type { Method } from "@/components/orders/pay";
import { useSession } from "@/components/session";
import { Page } from "@/components/shell";
import { Button, Card, DataTable, Dialog, Empty, Field, Input, Loading, MoneyInput, PageHead, Select } from "@/components/ui";
import { api, newKey, refresh, upload, useAction, useApi } from "@/lib/client";
import { cn, dayLabel } from "@/lib/format";

type Expense = { id: string; amount: number; date: string; description: string | null; attachmentId: string | null; voidedAt: string | null; voidReason: string | null; category: { id: string; name: string }; method: { name: string }; user: { name: string } };
type Data = { expenses: Expense[]; categories: { id: string; name: string }[]; methods: Method[] };
export function Expenses() {
  const { money, day } = useSession(), [r, setR] = useState({ from: `${day.slice(0, 7)}-01`, to: day }), [cat, setCat] = useState("");
  const { data: d, error } = useApi<Data>(r.from && r.to ? `/api/expenses?from=${r.from}&to=${r.to}` : null), [add, setAdd] = useState(false), [undo, setUndo] = useState<Expense | null>(null);
  const done = () => { setAdd(false); setUndo(null); void refresh("/api/expenses"); };
  if (error) return <Empty title="Expenses could not load">{error.message}</Empty>;
  if (!d) return <Loading />;
  const rows = d.expenses.filter((e) => !cat || e.category.id === cat), total = rows.filter((e) => !e.voidedAt).reduce((s, e) => s + e.amount, 0);
  return (
    <Page>
      <PageHead title="Expenses"><Button variant="primary" onClick={() => setAdd(true)}><Plus className="size-4" />Add expense</Button></PageHead>
      <div className="mb-4 flex flex-wrap items-end gap-3"><Field label="From"><Input type="date" value={r.from} max={r.to} onChange={(e) => setR({ ...r, from: e.target.value })} /></Field><Field label="To"><Input type="date" value={r.to} min={r.from} onChange={(e) => setR({ ...r, to: e.target.value })} /></Field><Field label="Category"><Select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All</option>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field><p className="num ml-auto text-right"><span className="block text-sm text-ink-2">Total</span><span className="text-2xl font-extrabold">{money(total)}</span></p></div>
      <Card><DataTable rows={rows} id={(e) => e.id} empty="No expenses in these dates" cols={[
        { head: "Date", cell: (e) => <span className="num whitespace-nowrap">{dayLabel(e.date)}</span> }, { head: "Category", cell: (e) => <span className={cn("font-semibold", e.voidedAt && "line-through")}>{e.category.name}</span> }, { head: "Description", cell: (e) => <>{e.description}{e.voidedAt && <span className="block text-sm text-chilli">Voided: {e.voidReason}</span>}</> },
        { head: "Paid by", cell: (e) => e.method.name }, { head: "Staff", cell: (e) => e.user.name }, { head: "Receipt", cell: (e) => e.attachmentId && <a className="inline-flex h-9 items-center gap-1 font-semibold underline underline-offset-2" href={`/api/media/${e.attachmentId}`} target="_blank" rel="noreferrer"><Paperclip className="size-4" />View</a> },
        { head: "Amount", right: true, cell: (e) => <span className={cn("font-semibold", e.voidedAt && "line-through")}>{money(e.amount)}</span> }, { head: "", right: true, cell: (e) => !e.voidedAt && <Button size="sm" onClick={() => setUndo(e)}>Void</Button> },
      ]} /></Card>
      <Dialog open={add} onClose={() => setAdd(false)} title="Add expense">{add && <ExpenseForm d={d} day={day} onDone={done} />}</Dialog>
      <Dialog open={!!undo} onClose={() => setUndo(null)} title="Void expense" description={undo && `${undo.category.name}, ${money(undo.amount)}. It stays in the list, crossed out.`} size="sm">{undo && <VoidForm id={undo.id} onDone={done} />}</Dialog>
    </Page>
  );
}
function VoidForm({ id, onDone }: { id: string; onDone: () => void }) {
  const [reason, setReason] = useState(""), { busy, run } = useAction();
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/api/expenses/${id}/void`, "POST", { reason }), "Expense voided").then((r) => r && onDone()); }}><Field label="Reason"><Input required autoFocus minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field><Button type="submit" variant="danger" size="lg" className="w-full" busy={busy}>Void expense</Button></form>;
}
function ExpenseForm({ d, day, onDone }: { d: Data; day: string; onDone: () => void }) {
  const { currency } = useSession(), { busy, run } = useAction(), [idempotencyKey] = useState(newKey), [fresh, setFresh] = useState<string | null>(null);
  const [f, setF] = useState({ categoryId: d.categories[0]?.id ?? "", amount: null as number | null, date: day, description: "", methodId: d.methods[0]?.id ?? "", attachmentId: null as string | null });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api("/api/expenses", "POST", { ...f, idempotencyKey }), "Expense added").then((r) => r && onDone()); }}>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Amount"><MoneyInput required autoFocus prefix={currency} value={f.amount} onChange={(amount) => setF({ ...f, amount })} /></Field><Field label="Date"><Input required type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field></div>
      {fresh === null ? <div className="flex items-end gap-2"><Field label="Category" className="flex-1"><Select required value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field><Button onClick={() => setFresh("")}>New category</Button></div>
        : <div className="flex items-end gap-2"><Field label="New category" className="flex-1"><Input autoFocus maxLength={40} value={fresh} onChange={(e) => setFresh(e.target.value)} /></Field><Button variant="dark" disabled={!fresh.trim()} busy={busy} onClick={() => void run(() => api<{ id: string }>("/api/expenses/categories", "POST", { name: fresh })).then(async (c) => { if (c) { await refresh("/api/expenses"); setF((x) => ({ ...x, categoryId: c.id })); setFresh(null); } })}>Add</Button><Button variant="ghost" onClick={() => setFresh(null)}>Back</Button></div>}
      <Field label="Description"><Input maxLength={200} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field><Field label="Paid by"><Select value={f.methodId} onChange={(e) => setF({ ...f, methodId: e.target.value })}>{d.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
      <Field label="Receipt photo or PDF"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="block w-full text-sm file:mr-3 file:h-11 file:rounded-lg file:border file:border-line file:bg-surface file:px-4 file:font-semibold" onChange={(e) => { const file = e.target.files?.[0]; if (file) void run(() => upload(file, "expense"), "Receipt attached").then((r) => r && setF((x) => ({ ...x, attachmentId: r.id }))); }} /></Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy} disabled={!f.amount}>Save expense</Button>
    </form>
  );
}
