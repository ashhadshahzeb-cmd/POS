"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Page } from "@/components/shell";
import { Button, Card, DataTable, Dialog, Empty, Field, Input, Loading, MoneyInput, NumberInput, PageHead, Select, Tabs, Tag } from "@/components/ui";
import { api, newKey, refresh, useAction, useApi, useLive } from "@/lib/client";
import { cn, dateTime, num } from "@/lib/format";

type Item = { id: string; name: string; sku: string | null; type: "RAW" | "FINISHED"; unit: string; quantity: number; minLevel: number; avgCost: number | null; value: number | null; low: boolean; };
type Move = { id: string; type: keyof typeof MOVES; quantity: number; balanceAfter: number; reason: string | null; createdAt: string; inventoryItem: { name: string; unit: string }; user: { name: string } | null; order: { orderNumber: string | null } | null; purchase: { number: string } | null };
type Data = { items: Item[] };
const MOVES = { OPENING: "Opening stock", PURCHASE: "Purchase", SALE: "Sale", SALE_REVERSAL: "Returned to stock", ADJUSTMENT: "Correction", WASTAGE: "Wastage" };

export function Inventory() {
  const { can, money } = useSession(), { data: d, error } = useApi<Data>("/api/inventory");
  useLive((m) => { if (m === "resync" || m.t === "stock") void refresh("/api/inventory"); });
  const [tab, setTab] = useState<"stock" | "history">("stock"), [show, setShow] = useState<"" | "RAW" | "FINISHED" | "LOW">(""), [q, setQ] = useState("");
  const [edit, setEdit] = useState<Item | "new" | null>(null), [adjust, setAdjust] = useState<Item | null>(null), [history, setHistory] = useState<Item | null>(null), { run } = useAction();
  if (error) return <Empty title="Stock could not load">{error.message}</Empty>;
  if (!d) return <Loading />;
  const rows = d.items.filter((i) => (show === "LOW" ? i.low : !show || i.type === show) && i.name.toLowerCase().includes(q.trim().toLowerCase())), low = d.items.filter((i) => i.low).length, value = d.items.reduce((s, i) => s + (i.value ?? 0), 0);
  const done = () => { setEdit(null); setAdjust(null); void refresh("/api/inventory"); };
  return (
    <Page>
      <PageHead title="Inventory">{can("inventory.manage") && <Button variant="primary" onClick={() => setEdit("new")}><Plus className="size-4" />Add stock item</Button>}</PageHead>
      <p className="num mb-4 text-ink-2">{d.items.length} items{can("costs.view") && <>, worth <strong className="text-ink">{money(value)}</strong></>}{low > 0 && <>, <strong className="text-chilli">{low} low</strong></>}</p>
      <Tabs className="mb-4 max-w-sm" value={tab} onChange={setTab} options={[{ value: "stock", label: "Stock" }, { value: "history", label: "Movement history" }]} />
      {tab === "history" ? <Card><Movements /></Card> : (
        <>
          <div className="mb-3 flex gap-2"><Input className="max-w-xs" placeholder="Search stock" aria-label="Search stock" value={q} onChange={(e) => setQ(e.target.value)} /><Select className="max-w-52" aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as "")}><option value="">Everything</option><option value="RAW">Raw materials</option><option value="FINISHED">Finished products</option><option value="LOW">Low stock only</option></Select></div>
          <Card><DataTable rows={rows} id={(i) => i.id} empty="No stock items here" cols={[
            { head: "Item", cell: (i) => <button type="button" className="text-left font-semibold underline-offset-2 hover:underline" onClick={() => setHistory(i)}>{i.name}{i.sku && <span className="block text-sm font-normal text-ink-2">{i.sku}</span>}</button> }, { head: "Type", cell: (i) => (i.type === "RAW" ? "Raw material" : "Finished product") },
            { head: "In stock", right: true, cell: (i) => <span className={cn("font-semibold", i.low && "text-chilli")}>{num(i.quantity)} {i.unit}{i.low && <Tag tone="chilli" className="ml-2">Low</Tag>}</span> }, { head: "Minimum", right: true, cell: (i) => `${num(i.minLevel)} ${i.unit}` },
            ...(can("costs.view") ? [{ head: "Average cost", right: true, cell: (i: Item) => `${money(i.avgCost ?? 0)} / ${i.unit}` }, { head: "Value", right: true, cell: (i: Item) => money(i.value ?? 0) }] : []),
            { head: "", right: true, cell: (i) => <>{can("inventory.adjust") && <Button size="sm" onClick={() => setAdjust(i)}>Adjust</Button>}{can("inventory.manage") && <><Button variant="ghost" size="icon" aria-label={`Edit ${i.name}`} onClick={() => setEdit(i)}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`Remove ${i.name}`} onClick={() => confirm(`Remove ${i.name} from stock? Its history is kept.`) && void run(async () => { await api(`/api/inventory/${i.id}`, "DELETE"); done(); }, "Removed")}><Trash2 className="size-4" /></Button></>}</> },
          ]} /></Card>
        </>
      )}
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add stock item" : "Edit stock item"}>{edit && <ItemForm i={edit === "new" ? undefined : edit} onDone={done} />}</Dialog>
      <Dialog open={!!adjust} onClose={() => setAdjust(null)} title={`Adjust ${adjust?.name}`} description={adjust && `${num(adjust.quantity)} ${adjust.unit} in stock`} size="sm">{adjust && <AdjustForm i={adjust} onDone={done} />}</Dialog>
      <Dialog open={!!history} onClose={() => setHistory(null)} title={`${history?.name}: movements`} size="lg">{history && <Movements itemId={history.id} />}</Dialog>
    </Page>
  );
}
function Movements({ itemId }: { itemId?: string }) {
  const [type, setType] = useState(""), [page, setPage] = useState(1);
  const { data } = useApi<Move[]>(`/api/inventory/movements?${new URLSearchParams({ page: String(page), ...(itemId ? { itemId } : {}), ...(type ? { type } : {}) })}`);
  return (
    <div>
      <div className="p-3"><Select className="max-w-56" aria-label="Movement type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">All movements</option>{Object.entries(MOVES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
      {!data ? <Loading /> : <DataTable rows={data} id={(m) => m.id} empty="No movements" cols={[{ head: "When", cell: (m) => <span className="num whitespace-nowrap">{dateTime(m.createdAt)}</span> }, ...(itemId ? [] : [{ head: "Item", cell: (m: Move) => m.inventoryItem.name }]), { head: "What", cell: (m) => <>{MOVES[m.type]}{(m.order?.orderNumber || m.purchase) && ` (${m.order?.orderNumber ?? m.purchase?.number})`}{m.reason && <span className="block text-sm text-ink-2">{m.reason}</span>}</> }, { head: "Change", right: true, cell: (m) => <span className={cn("font-semibold", m.quantity < 0 ? "text-chilli" : "text-leaf")}>{m.quantity > 0 && "+"}{num(m.quantity)} {m.inventoryItem.unit}</span> }, { head: "Balance", right: true, cell: (m) => num(m.balanceAfter) }, { head: "Staff", cell: (m) => m.user?.name }]} />}
      <div className="flex justify-center gap-2 p-3"><Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button><Button size="sm" disabled={(data?.length ?? 0) < 50} onClick={() => setPage(page + 1)}>Older</Button></div>
    </div>
  );
}
function ItemForm({ i, onDone }: { i?: Item; onDone: () => void }) {
  const { currency } = useSession(), { busy, run } = useAction();
  const [f, setF] = useState({ name: i?.name ?? "", sku: i?.sku ?? "", type: i?.type ?? ("RAW" as const), unit: i?.unit ?? "kg", minLevel: i?.minLevel ?? (0 as number | null), openingQty: null as number | null, openingCost: null as number | null });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const { openingQty, openingCost, ...x } = f, body = { ...x, minLevel: f.minLevel ?? 0 }; void run(() => (i ? api(`/api/inventory/${i.id}`, "PATCH", body) : api("/api/inventory", "POST", { ...body, openingQty: openingQty ?? 0, openingCost: openingCost ?? 0 })), "Saved").then((r) => r && onDone()); }}>
      <Field label="Name"><Input required autoFocus maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as "RAW" })}><option value="RAW">Raw material</option><option value="FINISHED">Finished product</option></Select></Field><Field label="Unit" hint="kg, g, litre, piece"><Input required maxLength={12} list="units" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field><datalist id="units">{["kg", "g", "litre", "ml", "piece", "pack", "bottle"].map((u) => <option key={u} value={u} />)}</datalist>
        <Field label="Minimum level" hint="Warns when stock is at or below this"><NumberInput value={f.minLevel} onChange={(minLevel) => setF({ ...f, minLevel })} /></Field><Field label="Item code (optional)"><Input maxLength={40} value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} /></Field>
        {!i && <><Field label="Quantity in stock now"><NumberInput value={f.openingQty} onChange={(openingQty) => setF({ ...f, openingQty })} /></Field><Field label={`Cost per ${f.unit || "unit"}`}><MoneyInput prefix={currency} value={f.openingCost} onChange={(openingCost) => setF({ ...f, openingCost })} /></Field></>}</div>
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Save</Button>
    </form>
  );
}
function AdjustForm({ i, onDone }: { i: Item; onDone: () => void }) {
  const { can, currency } = useSession(), [cost, setCost] = useState<number | null>(null);
  const [mode, setMode] = useState<"COUNT" | "ADD" | "REMOVE" | "WASTE">("COUNT"), [quantity, setQ] = useState<number | null>(null), [reason, setReason] = useState(""), [idempotencyKey] = useState(newKey), { busy, run } = useAction();
  const after = quantity === null ? null : mode === "COUNT" ? quantity : mode === "ADD" ? i.quantity + quantity : i.quantity - quantity;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/api/inventory/${i.id}/adjust`, "POST", { mode, quantity, reason, unitCost: mode === "ADD" ? cost : null, idempotencyKey }), "Stock updated").then((r) => r && onDone()); }}>
      <Field label="What happened?"><Select value={mode} onChange={(e) => setMode(e.target.value as "COUNT")}><option value="COUNT">I counted the stock</option><option value="WASTE">Wasted or spoiled</option><option value="ADD">Add to stock</option><option value="REMOVE">Remove from stock</option></Select></Field>
      <Field label={`${mode === "COUNT" ? "Counted amount" : "Amount"} (${i.unit})`} hint={after !== null && `Stock will be ${num(after)} ${i.unit}`}><NumberInput required autoFocus value={quantity} onChange={setQ} /></Field>{mode === "ADD" && can("costs.view") && <Field label={`Cost per ${i.unit}`} hint="What you paid. Leave blank to keep the current average cost."><MoneyInput prefix={currency} value={cost} onChange={setCost} /></Field>}<Field label="Reason"><Input required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy} disabled={quantity === null}>Save</Button>
    </form>
  );
}
