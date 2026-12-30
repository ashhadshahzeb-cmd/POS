"use client";

import { ArchiveRestore, ChevronDown, LayoutGrid, Minus, NotebookPen, Pause, Plus, Printer, ReceiptText, Save, Search, ShoppingCart, SlidersHorizontal, Trash2, WifiOff, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { BillDialog, canBill, itemsOf } from "@/components/orders/bill";
import { ChargeFields, DiscountFields, OrderDialog, type Detail, type DiscountDraft } from "@/components/orders/order-dialog";
import { PayDialog, quickCash, type Method, type PayLine } from "@/components/orders/pay";
import { printReceipts, showSlip } from "@/components/orders/print";
import { canRemove, RemoveDialog } from "@/components/orders/remove";
import { useSession } from "@/components/session";
import { TYPE_ICON } from "@/components/status";
import { Button, Dialog, Empty, Field, Input, Loading, MoneyInput, Tag, Textarea, Toggle } from "@/components/ui";
import { addLine, addonsPrice, cartBill, reprice, setNote, setQuantity, toItems, type CartLine, type MenuAddon, type MenuCategory, type MenuProduct } from "@/lib/cart";
import { api, newKey, refresh, useAction, useApi, useLive } from "@/lib/client";
import { cn, dateTime } from "@/lib/format";
import type { TaxRule } from "@/lib/pricing";
import { ORDER_TYPES, TYPE_LABEL, type OrderType } from "@/lib/workflow";

type Table = { id: string; name: string; seats: number; area: string | null; orders: { id: string; orderNumber: string; total: number }[] };
type Boot = {
  menu: MenuCategory[]; tables: Table[]; methods: Method[]; drafts: number; tax: (TaxRule & { name: string }) | null;
  discount: { maxBps: number; requireReason: boolean }; autoPrint: "none" | "customer" | "both"; autoPrintKitchen: boolean;
};
type Cart = {
  key: string; type: OrderType; lines: CartLine[]; tableId: string; customerName: string; customerPhone: string;
  notes: string; internalNotes: string; isPriority: boolean; discount: DiscountDraft; charges: { label: string; amount: number | null }[]; draftId: string | null; pay: string; tendered: number | null;
};
const LATER = "later";
const blank = (type: OrderType = "TAKEAWAY"): Cart => ({
  key: newKey(), type, lines: [], tableId: "", customerName: "", customerPhone: "", notes: "", internalNotes: "", isPriority: false,
  discount: { type: "PERCENT", value: null, reason: "" }, charges: [], draftId: null, pay: "", tendered: null,
});
const STORE = "pb-cart-v1";
type Placed = { id: string; orderNumber: string; total: number; paidTotal: number; duplicate: boolean; change: number; table?: string };

export function Pos() {
  const { money, can, currency, id: userId } = useSession();
  const router = useRouter(), addTo = useSearchParams().get("add");
  const { data: boot, error } = useApi<Boot>("/api/pos");
  const { data: target } = useApi<Detail>(addTo ? `/api/orders/${addTo}` : null, { keepPreviousData: false });
  const [saved, setCart] = useState<Cart>(blank);
  const cart = useMemo(() => ({ ...saved, lines: reprice(saved.lines, boot?.menu ?? []) }), [saved, boot]);
  const [ready, setReady] = useState(false);
  const [cat, setCat] = useState("all"), [q, setQ] = useState("");
  const [options, setOptions] = useState<MenuProduct | null>(null);
  const [dialog, setDialog] = useState<null | "tables" | "drafts" | "extras" | "split" | "hold" | "clear">(null);
  const [showCart, setShowCart] = useState(false);
  const [viewOrder, setViewOrder] = useState<string | null>(null);
  const [billing, setBilling] = useState(false), [removing, setRemoving] = useState<string[] | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const { busy, run } = useAction();
  const search = useRef<HTMLInputElement>(null);
  const online = useLive((m) => { if (m === "resync" || ["order", "menu", "settings"].includes(m.t)) void refresh("/api/pos", "/api/drafts", ...(addTo ? [`/api/orders/${addTo}`] : [])); });
  const set = useCallback((p: Partial<Cart>) => setCart((c) => ({ ...c, ...p })), []);

  // A refresh or a browser crash must not lose the order being typed in.
  const store = `${STORE}:${userId}${addTo ? `:${addTo}` : ""}`;
  useEffect(() => {
    let kept: Cart | null = null;
    try { kept = JSON.parse(localStorage.getItem(store) ?? "null") as Cart | null; } catch { /* start clean */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage only exists in the browser, after the first render
    setCart(kept?.lines ? { ...blank(), ...kept, type: kept.type === "DELIVERY" ? "TAKEAWAY" : kept.type } : blank());
    setReady(true);
  }, [store]);
  useEffect(() => { if (ready) try { if (addTo && !cart.lines.length) localStorage.removeItem(store); else localStorage.setItem(store, JSON.stringify(cart)); } catch { /* storage full */ } }, [cart, ready, store, addTo]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); search.current?.focus(); } };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (boot?.menu ?? []).filter((c) => term || cat === "all" || c.id === cat).map((c) => ({ ...c, products: term ? c.products.filter((p) => p.name.toLowerCase().includes(term)) : c.products })).filter((c) => c.products.length);
  }, [boot, cat, q]);

  if (error) return <Empty title="The POS could not load">{error.message}</Empty>;
  if (!boot || !ready) return <Loading label="Opening the POS" />;

  const discount = cart.discount.value ? { type: cart.discount.type, value: cart.discount.value } : null;
  const charges = cart.charges.filter((c) => c.label.trim() && c.amount).map((c) => ({ label: c.label.trim(), amount: c.amount! }));
  const bill = cartBill(cart.lines, addTo ? {} : { discount, charges, tax: boot.tax });
  const count = cart.lines.reduce((s, l) => s + l.quantity, 0);
  const cash = boot.methods.find((m) => m.kind === "CASH");
  const pay = !can("payments.take") || cart.type === "DINE_IN" ? LATER : cart.pay || (cash?.id ?? LATER);
  const payMethod = boot.methods.find((m) => m.id === pay);
  const table = boot.tables.find((t) => t.id === cart.tableId);
  const change = payMethod?.kind === "CASH" && cart.tendered !== null ? cart.tendered - bill.total : 0;

  const adding = !target || ["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(target.status);
  const read = (k: string) => { try { return { ...blank(), ...(JSON.parse(localStorage.getItem(k) ?? "null") as Cart | null) }; } catch { return blank(); } };
  const leave = () => { setShowCart(false); router.replace("/pos"); };
  /** A free table starts an order. A table in use reopens its order, taking along anything already typed in. */
  const openTable = (t: Table) => {
    const o = t.orders[0], main = `${STORE}:${userId}`;
    setDialog(null);
    if (o && !can("orders.edit")) return setViewOrder(o.id);
    if (o?.id === addTo) return;
    if (!o) {
      if (!addTo) return set({ type: "DINE_IN", tableId: t.id });
      localStorage.setItem(main, JSON.stringify({ ...read(main), type: "DINE_IN", tableId: t.id }));
      return leave();
    }
    if (!addTo && cart.lines.length) {
      const key = `${main}:${o.id}`, there = read(key);
      const lines = cart.lines.reduce((all, l) => (all.some((x) => x.key === l.key) ? setQuantity(all, l.key, all.find((x) => x.key === l.key)!.quantity + l.quantity) : [...all, l]), there.lines);
      localStorage.setItem(key, JSON.stringify({ ...there, lines, draftId: cart.draftId ?? there.draftId }));
      if (discount || charges.length || cart.notes) toast.warning("The discount, charges and notes were not moved. Set them on the table's order.");
      setCart(blank());
    }
    router.replace(`/pos?add=${o.id}`);
  };

  const tap = (p: MenuProduct, variantId?: string) => {
    const live = p.variants.filter((v) => v.isAvailable);
    const v = variantId ? live.find((x) => x.id === variantId) : live[0];
    if (!v) return;
    if (p.addons.length || (!variantId && live.length > 1)) return setOptions(p);
    setCart((c) => ({ ...c, lines: addLine(c.lines, p, v) }));
  };
  const payload = () => ({
    type: cart.type, tableId: cart.tableId || null, customerName: cart.customerName, customerPhone: cart.customerPhone,
    notes: cart.notes, internalNotes: cart.internalNotes, isPriority: cart.isPriority, items: toItems(cart.lines), discount: discount ? { ...discount, reason: cart.discount.reason } : null, charges,
    draftId: cart.draftId,
  });
  const reset = () => { setCart(blank(cart.type)); setShowCart(false); setDialog(null); setQ(""); };
  const after = () => refresh("/api/pos", "/api/drafts", "/api/orders");

  const place = (lines?: PayLine[]) => run(async () => {
    const payments = lines ?? (payMethod && bill.total > 0 ? [{ methodId: payMethod.id, amount: bill.total, tendered: payMethod.kind === "CASH" ? cart.tendered : null }] : []);
    const r = await api<Omit<Placed, "change">>("/api/orders", "POST", { ...payload(), idempotencyKey: cart.key, payments });
    const waits = cart.type === "DINE_IN" && r.paidTotal < r.total;
    setPlaced({ ...r, table: waits ? table?.name : undefined, change: payments.reduce((s, p) => s + (p.tendered ? Math.max(0, p.tendered - p.amount) : 0), 0) });
    if (r.duplicate) toast.info(`This order was already saved as ${r.orderNumber}. It was not placed twice.`);
    reset();
    const kinds = [...(boot.autoPrint !== "none" && !waits && can("receipts.customer") ? ["customer" as const] : []), ...(boot.autoPrint === "both" && !waits && can("receipts.admin") ? ["admin" as const] : []), ...(boot.autoPrintKitchen ? ["kitchen" as const] : [])];
    if (kinds.length && !r.duplicate) printReceipts(r.id, kinds);
    void after();
  });
  const append = () => run(async () => {
    await api(`/api/orders/${addTo}/items`, "POST", { items: toItems(cart.lines), idempotencyKey: cart.key });
    // The added items came from a held order, which is now used up.
    if (cart.draftId) await api(`/api/drafts/${cart.draftId}`, "DELETE").catch(() => {});
    if (boot.autoPrintKitchen) printReceipts(addTo!, ["kitchen"], { addedOnly: true });
    toast.success(target?.table ? `Added to table ${target.table.name}` : `Added to order ${target?.orderNumber}`);
    setCart(blank());
    void after();
    leave();
  });
  const park = (status: "DRAFT" | "HELD", heldLabel: string) => run(async () => { await api("/api/drafts", "POST", { ...payload(), status, heldLabel }); reset(); void after(); }, status === "HELD" ? "Order on hold" : "Draft saved");
  const lookup = async () => {
    if (cart.customerPhone.replace(/\D/g, "").length < 7) return;
    const { customer: c } = await api<{ customer: { name: string | null } | null }>(`/api/customers?phone=${encodeURIComponent(cart.customerPhone)}`).catch(() => ({ customer: null }));
    if (c) setCart((x) => ({ ...x, customerName: x.customerName || c.name || "" }));
  };

  const cartPanel = (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      {addTo ? (
        <div className="flex items-center justify-between gap-2 border-b bg-crust-soft px-4 py-3 text-amber">
          <p className="font-semibold">{target?.table ? `Table ${target.table.name}` : "Adding items"}<span className="num block text-sm font-normal">Order {target?.orderNumber ?? "…"}</span></p>
          <span className="flex items-center gap-1"><Button size="sm" onClick={() => setViewOrder(addTo)}>Details</Button><Button size="sm" onClick={leave}>{target?.table ? "Leave table" : "Stop"}</Button><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Back to the menu" onClick={() => setShowCart(false)}><X /></Button></span>
        </div>
      ) : (
        <div className="space-y-2 border-b p-3">
          <div className="flex items-center gap-2">
            <div role="radiogroup" aria-label="Order type" className="grid flex-1 grid-cols-2 gap-1 rounded-xl border bg-raised p-1">
              {ORDER_TYPES.map((t) => {
                const Icon = TYPE_ICON[t];
                return <button key={t} type="button" role="radio" aria-checked={cart.type === t} onClick={() => set({ type: t, pay: "" })} className={cn("flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-ink-2", cart.type === t && "bg-ink text-bg")}><Icon className="size-4" aria-hidden />{TYPE_LABEL[t]}</button>;
              })}
            </div>
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Close order" onClick={() => setShowCart(false)}><X /></Button>
          </div>
          {cart.type === "DINE_IN" && <Button className={cn("w-full justify-between", !table && "border-amber")} onClick={() => setDialog("tables")}>{table ? `Table ${table.name}` : "Choose a table"}<ChevronDown className="size-4" /></Button>}
            <details open={!!(cart.customerName || cart.customerPhone) || undefined}>
              <summary className="flex h-9 list-none items-center gap-1 text-sm font-medium text-ink-2"><Plus className="size-4" aria-hidden />Customer details (optional)</summary>
              <div className="grid grid-cols-2 gap-2 pt-1"><Input placeholder="Name" aria-label="Customer name" value={cart.customerName} onChange={(e) => set({ customerName: e.target.value })} /><Input placeholder="Phone" aria-label="Customer phone" type="tel" value={cart.customerPhone} onChange={(e) => set({ customerPhone: e.target.value })} onBlur={() => void lookup()} /></div>
            </details>
        </div>
      )}

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {addTo && target && (
          <section aria-label="Already ordered" className="border-b px-4 py-3">
            <h2 className="mb-1 text-sm font-bold text-ink-2">Already ordered</h2>
            <ul className="space-y-1">{itemsOf(target).map((i) => <li key={i.id} className="flex items-center gap-2"><span className="min-w-0 flex-1"><b className="num">{i.quantity}×</b> {i.name}{i.variant && `, ${i.variant}`}{i.addons.length > 0 && <span className="block text-sm text-ink-2">With {i.addons.join(", ")}</span>}</span><span className="num">{money(i.lineTotal)}</span>{canRemove(target, can) && <Button variant="ghost" size="iconSm" aria-label={`Remove ${i.name} from the order`} title="Remove" onClick={() => setRemoving(i.ids)}><Trash2 className="size-4 text-chilli" /></Button>}</li>)}</ul>
          </section>
        )}
        {addTo && !adding ? <Empty title="This order is closed">Nothing more can be added to it.</Empty> : !cart.lines.length ? <Empty title={addTo ? "Nothing new yet" : "No items yet"}>Tap a product to add it.</Empty> : (
          <ul className="divide-y">{cart.lines.map((l) => <CartRow key={l.key} l={l} onQty={(n) => set({ lines: setQuantity(cart.lines, l.key, n) })} onNote={(n) => set({ lines: setNote(cart.lines, l.key, n) })} />)}</ul>
        )}
      </div>

      <div className="border-t bg-raised p-3">
        {!addTo && (
          <div className="mb-2 flex gap-2">
            <Button size="sm" className="flex-1" onClick={() => setDialog("extras")}><SlidersHorizontal className="size-4" />Discount and notes</Button>
            <Button size="iconSm" aria-label="Hold order" title="Hold order" disabled={!cart.lines.length} onClick={() => setDialog("hold")}><Pause className="size-4" /></Button>
            <Button size="iconSm" aria-label="Save as draft" title="Save as draft" disabled={!cart.lines.length} busy={busy} onClick={() => void park("DRAFT", "")}><Save className="size-4" /></Button>
            <Button size="iconSm" variant="danger" aria-label="Clear order" title="Clear order" disabled={!cart.lines.length} onClick={() => setDialog("clear")}><Trash2 className="size-4" /></Button>
          </div>
        )}
        <dl className="num space-y-0.5 text-[15px]">
          {(bill.total !== bill.subtotal || bill.taxAmount > 0) && <div className="flex justify-between text-ink-2"><dt>Subtotal</dt><dd>{money(bill.subtotal)}</dd></div>}
          {bill.discountAmount > 0 && <div className="flex justify-between text-leaf"><dt>Discount</dt><dd>{money(-bill.discountAmount)}</dd></div>}
          {charges.map((c, i) => <div key={i} className="flex justify-between text-ink-2"><dt>{c.label}</dt><dd>{money(c.amount)}</dd></div>)}
          {bill.taxAmount > 0 && <div className="flex justify-between text-ink-2"><dt>{boot.tax?.name}{boot.tax?.inclusive && " (included)"}</dt><dd>{money(bill.taxAmount)}</dd></div>}
          {addTo && target && cart.lines.length > 0 && <div className="flex justify-between text-ink-2"><dt>Already ordered</dt><dd>{money(target.total)}</dd></div>}
          <div className="flex items-baseline justify-between pt-1"><dt className="font-bold">{!addTo ? "Total" : cart.lines.length ? "New items" : "Total so far"}</dt><dd className="text-3xl font-extrabold">{addTo && !target ? "…" : money(target && !cart.lines.length ? target.total : bill.total)}</dd></div>
        </dl>
        {!addTo && cart.type === "DINE_IN" && <p className="mt-2 flex items-center justify-between gap-2 text-sm text-ink-2">Paid with the bill, after the meal.{can("payments.take") && <button type="button" disabled={!bill.total} onClick={() => setDialog("split")} className="h-10 font-semibold text-ink underline underline-offset-2 disabled:opacity-45">Pay now</button>}</p>}
        {!addTo && cart.type !== "DINE_IN" && can("payments.take") && (
          <>
            <div role="radiogroup" aria-label="Payment" className="mt-2 flex flex-wrap gap-1.5">
              {[...boot.methods.map((m) => ({ id: m.id, name: m.name })), { id: LATER, name: "Pay later" }].map((m) => <button key={m.id} type="button" role="radio" aria-checked={pay === m.id} onClick={() => set({ pay: m.id, tendered: null })} className={cn("h-10 rounded-lg border bg-surface px-3 text-sm font-semibold", pay === m.id && "border-ink bg-ink text-bg")}>{m.name}</button>)}
              <button type="button" disabled={!bill.total} onClick={() => setDialog("split")} className="h-10 rounded-lg px-2 text-sm font-semibold underline underline-offset-2 disabled:opacity-45">Split or part pay</button>
            </div>
            {payMethod?.kind === "CASH" && bill.total > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="w-32"><MoneyInput prefix={currency} aria-label="Cash received" placeholder="Received" className="h-10" value={cart.tendered} onChange={(tendered) => set({ tendered })} /></span>
                {quickCash(bill.total).slice(1).map((n) => <Button key={n} size="sm" className="h-10" onClick={() => set({ tendered: n })}>{money(n)}</Button>)}
                {change > 0 && <span className="num ml-auto font-bold">Change {money(change)}</span>}
                {change < 0 && <span className="ml-auto text-sm text-chilli">Not enough cash</span>}
              </div>
            )}
          </>
        )}
        <Button variant="primary" size="lg" className="mt-3 w-full" busy={busy} disabled={!cart.lines.length || (addTo ? !target || !adding : change < 0)} onClick={() => {
          if (addTo) return void append();
          if (cart.type === "DINE_IN" && !cart.tableId) return setDialog("tables");
          void place();
        }}>{addTo ? "Send to kitchen" : cart.type === "DINE_IN" ? (table ? `Save to table ${table.name}` : "Choose a table") : `Place order${payMethod ? ` and take ${payMethod.name}` : ""}`}</Button>
        {addTo && target && canBill(target, can) && <Button size="lg" variant={cart.lines.length ? "outline" : "dark"} className="mt-2 w-full" disabled={cart.lines.length > 0} onClick={() => setBilling(true)}><ReceiptText className="size-5" />{cart.lines.length ? "Send the new items before the bill" : "Bill and place order"}</Button>}
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 p-3 pb-2">
          <span className="relative min-w-40 flex-1"><Search className="absolute top-3 left-3 size-5 text-ink-2" aria-hidden /><Input ref={search} className="pl-10" placeholder="Search products" aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
            if (e.key === "Enter" && q.trim() && shown[0]?.products[0]?.isAvailable) { tap(shown[0].products[0]); setQ(""); }
            if (e.key === "Escape") setQ("");
          }} />{q && <button type="button" aria-label="Clear search" className="absolute top-0 right-0 grid size-11 place-items-center" onClick={() => setQ("")}><X className="size-4" /></button>}</span>
          <Button onClick={() => setDialog("tables")}><LayoutGrid className="size-4" />Tables</Button>
          <Button onClick={() => setDialog("drafts")}><ArchiveRestore className="size-4" />Saved{boot.drafts > 0 && <span className="num rounded-full bg-crust px-1.5 text-xs text-on-crust">{boot.drafts}</span>}</Button>
          {!online && <Tag tone="amber"><WifiOff className="size-3.5" aria-hidden />Reconnecting</Tag>}
        </div>
        <div className="scroll-thin flex shrink-0 gap-2 overflow-x-auto px-3 pb-2" role="tablist" aria-label="Categories">
          {[{ id: "all", name: "All", color: "" }, ...boot.menu].map((c) => <button key={c.id} type="button" role="tab" aria-selected={!q && cat === c.id} onClick={() => { setCat(c.id); setQ(""); }} className={cn("flex h-11 shrink-0 items-center gap-2 rounded-lg border bg-surface px-4 font-semibold", !q && cat === c.id && "border-ink bg-ink text-bg")}>{c.color && <span className="size-2.5 rounded-full" style={{ background: c.color }} aria-hidden />}{c.name}</button>)}
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-24 lg:pb-3">
          {!shown.length && <Empty title={q ? `Nothing called “${q}”` : "The menu is empty"}>{q ? "Check the spelling, or clear the search." : "Add products on the Menu screen."}</Empty>}
          {shown.map((c) => (
            <section key={c.id} className="mb-4">
              <h2 className="mb-2 text-sm font-bold text-ink-2">{c.name}</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(158px,1fr))] gap-2.5">{c.products.map((p) => <ProductCard key={p.id} p={p} color={c.color} inCart={cart.lines.filter((l) => l.productId === p.id).reduce((s, l) => s + l.quantity, 0)} onTap={(v) => tap(p, v)} />)}</div>
            </section>
          ))}
        </div>
      </div>
      <aside aria-label="Current order" className="hidden w-[400px] shrink-0 border-l lg:block">{cartPanel}</aside>
      {!showCart && <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-surface p-3 lg:hidden"><Button variant="primary" size="lg" className="w-full justify-between" onClick={() => setShowCart(true)}><span className="flex items-center gap-2"><ShoppingCart className="size-5" />{addTo && (target?.table ? `Table ${target.table.name}, ` : "")}{count} {addTo && "new "}item{count === 1 ? "" : "s"}</span><span className="num">{money(addTo && !count ? target?.total ?? 0 : bill.total)}</span></Button></div>}
      {showCart && <div className="fixed inset-0 z-30 lg:hidden">{cartPanel}</div>}

      {options && <OptionsDialog p={options} onClose={() => setOptions(null)} onAdd={(variantId, addons, quantity, note) => { const v = options.variants.find((x) => x.id === variantId)!; setCart((c) => ({ ...c, lines: addLine(c.lines, options, v, { addons, quantity, note }) })); setOptions(null); }} />}
      <Dialog open={dialog === "tables"} onClose={() => setDialog(null)} title="Tables" description="Pick a free table to start an order, or a table in use to add items or make its bill." size="lg">
        {!boot.tables.length ? <Empty title="No tables set up">Add tables in Settings.</Empty> : <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">{boot.tables.map((t) => {
          const o = t.orders[0];
          return <button key={t.id} type="button" onClick={() => openTable(t)} className={cn("min-h-24 rounded-xl border-2 bg-surface p-2.5 text-left", o ? "border-crust bg-crust-soft" : !addTo && cart.type === "DINE_IN" && cart.tableId === t.id ? "border-ink" : "border-line hover:border-ink-2")}><span className="block text-xl font-extrabold">{t.name}</span><span className="block text-sm text-ink-2">{o ? o.orderNumber : `${t.seats} seats`}</span><span className="num block text-sm font-semibold">{o ? money(o.total) : "Free"}</span></button>;
        })}</div>}
      </Dialog>
      <Dialog open={dialog === "drafts"} onClose={() => setDialog(null)} title="Saved orders" size="lg">{dialog === "drafts" && <Drafts menu={boot.menu} onLoad={(c) => { if (cart.lines.length && !confirm("Replace the order you are working on?")) return; setCart({ ...blank(c.type), ...c }); setDialog(null); setShowCart(true); }} />}</Dialog>
      <Dialog open={dialog === "extras"} onClose={() => setDialog(null)} title="Discount and notes" footer={<Button variant="primary" onClick={() => setDialog(null)}>Done</Button>}>
        <div className="space-y-5">
          {can("orders.discount") && <div><DiscountFields value={cart.discount} onChange={(d) => set({ discount: d })} /><p className="mt-1.5 text-sm text-ink-2">{can("orders.discount_any") ? "You can give any discount." : `Above ${boot.discount.maxBps / 100}% a manager has to approve.`}</p></div>}
          <div><p className="mb-1.5 text-sm font-medium">Custom charges</p><ChargeFields value={cart.charges} onChange={(c) => set({ charges: c })} /></div>
          <Field label="Instructions for the kitchen"><Textarea maxLength={300} value={cart.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
          <Field label="Internal notes" hint="Staff only. Never on the customer receipt."><Textarea maxLength={300} value={cart.internalNotes} onChange={(e) => set({ internalNotes: e.target.value })} /></Field>
          <Toggle label="Priority order" hint="Goes to the top of the kitchen screen" checked={cart.isPriority} onChange={(isPriority) => set({ isPriority })} />
        </div>
      </Dialog>
      <Dialog open={dialog === "hold"} onClose={() => setDialog(null)} title="Hold order" size="sm">{dialog === "hold" && <HoldForm busy={busy} initial={cart.customerName} onSave={(l) => void park("HELD", l)} />}</Dialog>
      <Dialog open={dialog === "clear"} onClose={() => setDialog(null)} title="Clear this order?" description="All items and details entered here will be removed. Nothing has been sent to the kitchen." size="sm" footer={<><Button onClick={() => setDialog(null)}>Keep it</Button><Button variant="danger" onClick={reset}>Clear order</Button></>} />
      <PayDialog open={dialog === "split"} onClose={() => setDialog(null)} title="Pay and place order" due={bill.total} methods={boot.methods} busy={busy} onPay={(l) => { if (cart.type === "DINE_IN" && !cart.tableId) { setDialog("tables"); return; } void place(l); }} />
      <Dialog open={!!placed} onClose={() => setPlaced(null)} title={placed?.table ? `Saved to table ${placed.table}` : "Order placed"} size="sm">
        {placed && (
          <div className="text-center">
            <p className="num text-4xl font-black">{placed.orderNumber}</p>
            <p className="num mt-1 text-ink-2">{money(placed.total)}, {placed.paidTotal >= placed.total ? "paid" : placed.paidTotal > 0 ? `${money(placed.total - placed.paidTotal)} still due` : "not paid yet"}</p>
            {placed.table && <p className="mt-3 text-ink-2">Open Tables and pick {placed.table} to add items or make the bill.</p>}
            {placed.change > 0 && <p className="num mt-4 rounded-xl bg-leaf-soft py-3 text-2xl font-extrabold text-leaf">Give {money(placed.change)} change</p>}
            <div className="mt-5 grid grid-cols-2 gap-2">
              {!placed.table && can("receipts.customer") && <Button onClick={() => showSlip(placed.id, ["customer"])}><Printer className="size-4" />Customer</Button>}
              {!placed.table && can("receipts.admin") && <Button onClick={() => showSlip(placed.id, ["admin"])}><Printer className="size-4" />Admin</Button>}
              {!placed.table && can("receipts.customer") && can("receipts.admin") && <Button onClick={() => showSlip(placed.id, ["customer", "admin"])}><Printer className="size-4" />Both</Button>}
              <Button className={cn(placed.table && "col-span-2")} onClick={() => showSlip(placed.id, ["kitchen"])}><Printer className="size-4" />Kitchen ticket</Button>
            </div>
            <Button variant="primary" size="lg" autoFocus className="mt-3 w-full" onClick={() => setPlaced(null)}>Next order</Button>
          </div>
        )}
      </Dialog>
      {target && <RemoveDialog o={target} ids={removing} onClose={() => setRemoving(null)} />}
      <BillDialog id={billing ? addTo : null} onClose={(done) => { setBilling(false); if (done) leave(); }} />
      <OrderDialog id={viewOrder} onClose={() => setViewOrder(null)} />
    </div>
  );
}

function ProductCard({ p, color, inCart, onTap }: { p: MenuProduct; color: string; inCart: number; onTap: (variantId?: string) => void }) {
  const { money } = useSession();
  const live = p.variants.filter((v) => v.isAvailable), off = !p.isAvailable || !live.length;
  // Two or three plain sizes fit on the card itself, which saves a tap.
  const inline = !off && live.length > 1 && live.length <= 3 && !p.addons.length;
  const face = (
    <>
      {p.imageId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/media/${p.imageId}`} alt="" loading="lazy" className="mb-2 aspect-[5/3] w-full rounded-lg object-cover" />
      ) : <span className="mb-2 block h-1.5 w-10 rounded-full" style={{ background: color }} aria-hidden />}
      <span className="block leading-snug font-bold">{p.name}</span>
      {p.isCombo && <span className="block text-sm text-ink-2">{p.comboItems.map((c) => `${c.quantity} ${c.variant.product.name}`).join(", ")}</span>}
    </>
  );
  const badge = inCart > 0 && <span className="num absolute top-2 right-2 grid h-7 min-w-7 place-items-center rounded-full bg-ink px-1.5 text-sm font-bold text-bg">{inCart}</span>;
  if (inline) return (
    <div className="relative flex min-h-28 flex-col rounded-xl border bg-surface p-3">{badge}{face}
      <div className="mt-auto grid gap-1.5 pt-2">{live.map((v) => <button key={v.id} type="button" onClick={() => onTap(v.id)} className="num flex h-10 items-center justify-between rounded-lg border bg-raised px-2.5 text-sm font-semibold active:bg-crust active:text-on-crust"><span>{v.name}</span><span>{money(v.price)}</span></button>)}</div>
    </div>
  );
  return (
    <button type="button" disabled={off} onClick={() => onTap()} className="relative flex min-h-28 flex-col rounded-xl border bg-surface p-3 text-left hover:border-ink-2 active:bg-crust-soft disabled:opacity-55">
      {badge}{face}
      <span className="num mt-auto pt-2 text-lg font-extrabold">{off ? <span className="text-base text-chilli">Sold out</span> : <>{live.length > 1 && <span className="text-sm font-medium text-ink-2">from </span>}{money(Math.min(...live.map((v) => v.price)))}</>}</span>
    </button>
  );
}

function CartRow({ l, onQty, onNote }: { l: CartLine; onQty: (n: number) => void; onNote: (n: string) => void }) {
  const { money } = useSession();
  const [edit, setEdit] = useState(false), [note, setText] = useState(l.note);
  return (
    <li className="px-3 py-2.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1"><p className="leading-snug font-semibold">{l.name}{l.variant && `, ${l.variant}`}</p>{l.addons.length > 0 && <p className="text-sm text-ink-2">With {l.addons.map((a) => a.name).join(", ")}</p>}{l.note && !edit && <p className="text-sm text-amber">{l.note}</p>}</div>
        <p className="num font-bold whitespace-nowrap">{money((l.unitPrice + addonsPrice(l)) * l.quantity)}</p>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <Button size="iconSm" className="size-10" aria-label={l.quantity === 1 ? `Remove ${l.name}` : `One less ${l.name}`} onClick={() => onQty(l.quantity - 1)}>{l.quantity === 1 ? <Trash2 className="size-4 text-chilli" /> : <Minus className="size-4" />}</Button>
        <input aria-label={`Quantity of ${l.name}`} inputMode="numeric" className="num h-10 w-12 rounded-lg border bg-surface text-center text-lg font-bold" value={l.quantity} onFocus={(e) => e.target.select()} onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n > 0) onQty(n); }} />
        <Button size="iconSm" className="size-10" aria-label={`One more ${l.name}`} onClick={() => onQty(l.quantity + 1)}><Plus className="size-4" /></Button>
        <span className="num ml-1 text-sm text-ink-2">{money(l.unitPrice + addonsPrice(l))} each</span>
        <Button size="sm" variant="ghost" className="ml-auto h-10" onClick={() => setEdit(!edit)}><NotebookPen className="size-4" />Note</Button>
      </div>
      {edit && <form className="mt-1.5 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); onNote(note); setEdit(false); }}><Input autoFocus maxLength={140} placeholder="For example: no mayo" aria-label={`Note for ${l.name}`} value={note} onChange={(e) => setText(e.target.value)} /><Button type="submit" variant="dark">Save</Button></form>}
    </li>
  );
}

export function OptionsDialog({ p, onClose, onAdd }: { p: MenuProduct; onClose: () => void; onAdd: (variantId: string, addons: MenuAddon[], quantity: number, note: string) => void }) {
  const { money } = useSession();
  const live = p.variants.filter((v) => v.isAvailable);
  const [v, setV] = useState(live[0].id), [picked, setPicked] = useState<string[]>([]), [n, setN] = useState(1), [note, setText] = useState("");
  const addons = p.addons.map((a) => a.addon).filter((a) => picked.includes(a.id));
  const total = (live.find((x) => x.id === v)!.price + addons.reduce((s, a) => s + a.price, 0)) * n;
  const row = (on: boolean) => cn("flex min-h-12 w-full items-center justify-between rounded-lg border-2 px-3 font-semibold", on ? "border-ink bg-crust-soft" : "border-line bg-surface");
  return (
    <Dialog open onClose={onClose} title={p.name} footer={<div className="flex w-full items-center gap-2"><Button size="icon" className="size-14" aria-label="One less" disabled={n <= 1} onClick={() => setN(n - 1)}><Minus /></Button><span className="num w-8 text-center text-xl font-bold">{n}</span><Button size="icon" className="size-14" aria-label="One more" onClick={() => setN(n + 1)}><Plus /></Button><Button variant="primary" size="lg" className="flex-1" onClick={() => onAdd(v, addons, n, note)}>Add {money(total)}</Button></div>}>
      <div className="space-y-5">
        {live.length > 1 && <div role="radiogroup" aria-label="Size" className="grid gap-2 sm:grid-cols-2">{live.map((x) => <button key={x.id} type="button" role="radio" aria-checked={v === x.id} className={row(v === x.id)} onClick={() => setV(x.id)}>{x.name}<span className="num">{money(x.price)}</span></button>)}</div>}
        {p.addons.length > 0 && <div><p className="mb-1.5 text-sm font-medium">Extras</p><div className="grid gap-2 sm:grid-cols-2">{p.addons.map(({ addon: a }) => { const on = picked.includes(a.id); return <button key={a.id} type="button" role="checkbox" aria-checked={on} className={row(on)} onClick={() => setPicked(on ? picked.filter((x) => x !== a.id) : [...picked, a.id])}>{a.name}<span className="num">+{money(a.price)}</span></button>; })}</div></div>}
        <Field label="Note for the kitchen"><Input maxLength={140} value={note} onChange={(e) => setText(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

function HoldForm({ busy, initial, onSave }: { busy: boolean; initial: string; onSave: (label: string) => void }) {
  const [label, setLabel] = useState(initial);
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(label); }}><Field label="Name to find it by" hint="For example: blue shirt, or a customer's name"><Input autoFocus maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} /></Field><Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Hold order</Button></form>;
}

type Draft = {
  id: string; status: "DRAFT" | "HELD"; heldLabel: string | null; type: OrderType; tableId: string | null; customerName: string | null; customerPhone: string | null; notes: string | null; internalNotes: string | null; isPriority: boolean;
  discountType: "PERCENT" | "FIXED" | null; discountValue: number; discountReason: string | null; total: number; createdAt: string; cashier: { name: string } | null; table: { name: string } | null; charges: { label: string; amount: number }[];
  items: { variantId: string; quantity: number; note: string | null; addons: { addonId: string }[] }[];
};
function Drafts({ menu, onLoad }: { menu: MenuCategory[]; onLoad: (c: Partial<Cart> & { type: OrderType }) => void }) {
  const { money } = useSession();
  const { data } = useApi<Draft[]>("/api/drafts");
  const { busy, run } = useAction();
  const load = (d: Draft) => {
    const products = menu.flatMap((c) => c.products);
    let lines: CartLine[] = [], missing = 0;
    // Rebuilt from today's menu, so a held order never keeps an old price.
    for (const i of d.items) {
      const p = products.find((x) => x.variants.some((v) => v.id === i.variantId)), v = p?.variants.find((x) => x.id === i.variantId);
      if (!p || !v || !p.isAvailable || !v.isAvailable) { missing++; continue; }
      lines = addLine(lines, p, v, { quantity: i.quantity, note: i.note ?? "", addons: p.addons.map((a) => a.addon).filter((a) => i.addons.some((x) => x.addonId === a.id)) });
    }
    if (missing) toast.warning(`${missing} item${missing === 1 ? " is" : "s are"} no longer available and ${missing === 1 ? "was" : "were"} left out.`);
    const s = (v: string | null) => v ?? "";
    onLoad({ type: d.type === "DELIVERY" ? "TAKEAWAY" : d.type, draftId: d.id, lines, tableId: s(d.tableId), customerName: s(d.customerName), customerPhone: s(d.customerPhone), notes: s(d.notes), internalNotes: s(d.internalNotes), isPriority: d.isPriority, discount: { type: d.discountType ?? "PERCENT", value: d.discountType ? d.discountValue : null, reason: s(d.discountReason) }, charges: d.charges.map((c) => ({ label: c.label, amount: c.amount })) });
  };
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="Nothing saved">Held orders and drafts appear here.</Empty>;
  return <ul className="divide-y">{data.map((d) => (
    <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1"><p className="font-semibold">{d.heldLabel || d.customerName || (d.table ? `Table ${d.table.name}` : TYPE_LABEL[d.type])} <Tag>{d.status === "HELD" ? "On hold" : "Draft"}</Tag></p><p className="text-sm text-ink-2">{d.items.reduce((s, i) => s + i.quantity, 0)} items, {money(d.total)}, {dateTime(d.createdAt)}, {d.cashier?.name}</p></div>
      <Button size="icon" variant="danger" aria-label="Delete saved order" busy={busy} onClick={() => confirm("Delete this saved order?") && void run(async () => { await api(`/api/drafts/${d.id}`, "DELETE"); await refresh("/api/drafts", "/api/pos"); })}><Trash2 className="size-4" /></Button>
      <Button variant="primary" onClick={() => load(d)}>Resume</Button>
    </li>
  ))}</ul>;
}
