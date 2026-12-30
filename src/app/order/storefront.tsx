"use client";

import { Clock3, MapPin, Minus, Phone, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Wordmark } from "@/components/brand";
import { ORDER_TYPES, TYPE_LABEL, type OrderType } from "@/lib/workflow";
import { Button, Dialog, Empty, Field, Input, Loading, Select, Tag } from "@/components/ui";
import { addLine, addonsPrice, cartBill, reprice, setQuantity, toItems, type CartLine, type MenuAddon, type MenuCategory, type MenuProduct } from "@/lib/cart";
import { api, newKey, useAction, useApi } from "@/lib/client";
import { cn } from "@/lib/format";
import { money as fmt } from "@/lib/money";
import type { TaxRule } from "@/lib/pricing";

type Store = {
  restaurant: { name: string; tagline: string; address: string; phone: string; logoId: string | null; currency: string }; menu: MenuCategory[]; tables: { id: string; name: string }[];
  taking: boolean; enabled: boolean; closedMessage: string; hours: { closed: boolean; open: string; close: string }[]; types: Record<(typeof ORDER_TYPES)[number], boolean>;
  prepMinutes: number; tax: (TaxRule & { name: string }) | null;
};
const STORE = "pb-web-cart-v1", DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function Storefront() {
  const { data: s, error } = useApi<Store>("/api/public/menu", { refreshInterval: 60_000 });
  const [saved, setLines] = useState<CartLine[]>([]), [ready, setReady] = useState(false);
  const [pick, setPick] = useState<MenuProduct | null>(null), [open, setOpen] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- storage only exists in the browser, after the first render
  useEffect(() => { try { setLines(JSON.parse(localStorage.getItem(STORE) ?? "[]") as CartLine[]); } catch { /* start empty */ } setReady(true); }, []);
  useEffect(() => { if (ready) try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private mode */ } }, [saved, ready]);
  const lines = useMemo(() => reprice(saved, s?.menu ?? []), [saved, s]);

  if (error) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><Wordmark className="mb-5 justify-center" /><h1 className="text-xl font-bold">Online ordering is not available right now</h1><p className="mt-1 text-ink-2">Please try again in a few minutes, or call the restaurant.</p></div></main>;
  if (!s || !ready) return <Loading label="Loading the menu" />;
  const money = (n: number) => fmt(n, s.restaurant.currency), count = lines.reduce((n, l) => n + l.quantity, 0), bill = cartBill(lines, {});
  const menu = s.menu.filter((c) => c.products.length);
  return (
    <>
      <header className="bg-chrome text-chrome-ink">
        <div className="mx-auto max-w-5xl px-4 py-6">
          <Wordmark logoId={s.restaurant.logoId} name={s.restaurant.name} />
          <h1 className="wide mt-6 max-w-xl text-3xl leading-tight font-black sm:text-5xl">{s.restaurant.tagline || "Order online"}</h1>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[15px] text-chrome-ink-2 [&_li]:flex [&_li]:items-center [&_li]:gap-1.5 [&_svg]:size-4">
            {s.taking && <li><Clock3 aria-hidden />Ready in about {s.prepMinutes} minutes</li>}
            {s.restaurant.phone && <li><Phone aria-hidden /><a className="underline underline-offset-2" href={`tel:${s.restaurant.phone}`}>{s.restaurant.phone}</a></li>}
            {s.restaurant.address && <li><MapPin aria-hidden />{s.restaurant.address}</li>}
          </ul>
        </div>
      </header>
      {!s.taking && <div className="bg-crust text-on-crust"><div className="mx-auto max-w-5xl px-4 py-3"><p className="font-bold">{s.enabled ? "We are closed right now" : "Online ordering is paused"}</p><p>{s.closedMessage}</p>
        {s.enabled && <details><summary className="font-semibold underline underline-offset-2">Opening hours</summary><ul className="num mt-1">{s.hours.map((h, i) => <li key={i} className="flex max-w-xs justify-between"><span>{DAYS[i]}</span><span>{h.closed ? "Closed" : `${h.open} to ${h.close}`}</span></li>)}</ul></details>}</div></div>}
      <nav aria-label="Menu categories" className="sticky top-0 z-10 border-b bg-surface"><div className="scroll-thin mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 py-2">{menu.map((c) => <a key={c.id} href={`#c-${c.id}`} className="flex h-11 shrink-0 items-center rounded-lg px-3.5 font-semibold hover:bg-raised">{c.name}</a>)}</div></nav>
      <main className="mx-auto max-w-5xl px-4 pt-5 pb-28">
        {!menu.length && <Empty title="The menu is being updated">Please check back soon.</Empty>}
        {menu.map((c) => (
          <section key={c.id} id={`c-${c.id}`} className="mb-8 scroll-mt-20">
            <h2 className="wide mb-3 text-xl font-extrabold">{c.name}</h2>
            <ul className="grid gap-2.5 md:grid-cols-2">{c.products.map((p) => {
              const live = p.variants.filter((v) => v.isAvailable), off = !p.isAvailable || !live.length;
              return (
                <li key={p.id}><button type="button" disabled={off || !s.taking} onClick={() => (live.length > 1 || p.addons.length ? setPick(p) : setLines(addLine(saved, p, live[0])))} className="flex h-full w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left hover:border-ink-2 disabled:cursor-default disabled:hover:border-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.imageId && <img src={`/api/media/${p.imageId}`} alt="" loading="lazy" className="size-20 shrink-0 rounded-lg object-cover" />}
                  <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold">{p.name}</span>{p.description && <span className="block text-sm text-ink-2">{p.description}</span>}{p.isCombo && <span className="block text-sm text-ink-2">{p.comboItems.map((x) => `${x.quantity} ${x.variant.product.name}`).join(", ")}</span>}
                    <span className="num mt-1 block font-semibold">{p.variants.map((v) => (p.variants.length > 1 ? `${v.name} ${money(v.price)}` : money(v.price))).join(", ")}</span></span>
                  {off ? <Tag>Sold out</Tag> : s.taking && <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-crust text-on-crust"><Plus aria-hidden /><span className="sr-only">Add</span></span>}
                </button></li>
              );
            })}</ul>
          </section>
        ))}
      </main>
      {count > 0 && !open && <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-surface p-3"><Button variant="primary" size="lg" className="mx-auto flex w-full max-w-5xl justify-between" onClick={() => setOpen(true)}><span className="flex items-center gap-2"><ShoppingBag className="size-5" />View order ({count})</span><span className="num">{money(bill.subtotal)}</span></Button></div>}
      {pick && <Choose p={pick} money={money} onClose={() => setPick(null)} onAdd={(v, addons, quantity, note) => { setLines(addLine(saved, pick, pick.variants.find((x) => x.id === v)!, { addons, quantity, note })); setPick(null); }} />}
      <Dialog open={open} onClose={() => setOpen(false)} title="Your order" size="lg">{open && <Checkout s={s} lines={lines} setLines={setLines} money={money} />}</Dialog>
    </>
  );
}

function Choose({ p, money, onClose, onAdd }: { p: MenuProduct; money: (n: number) => string; onClose: () => void; onAdd: (variantId: string, addons: MenuAddon[], quantity: number, note: string) => void }) {
  const live = p.variants.filter((v) => v.isAvailable);
  const [v, setV] = useState(live[0].id), [picked, setPicked] = useState<string[]>([]), [n, setN] = useState(1), [note, setNote] = useState("");
  const addons = p.addons.map((a) => a.addon).filter((a) => picked.includes(a.id));
  const row = "flex min-h-12 items-center gap-3 rounded-lg border px-3 font-medium has-checked:border-ink has-checked:bg-crust-soft";
  return (
    <Dialog open onClose={onClose} title={p.name} description={p.description} footer={<div className="flex w-full items-center gap-2"><Button size="icon" className="size-14" aria-label="One less" disabled={n <= 1} onClick={() => setN(n - 1)}><Minus /></Button><span className="num w-8 text-center text-xl font-bold">{n}</span><Button size="icon" className="size-14" aria-label="One more" disabled={n >= 50} onClick={() => setN(n + 1)}><Plus /></Button><Button variant="primary" size="lg" className="flex-1" onClick={() => onAdd(v, addons, n, note)}>Add {money((live.find((x) => x.id === v)!.price + addons.reduce((t, a) => t + a.price, 0)) * n)}</Button></div>}>
      <div className="space-y-5">
        {live.length > 1 && <fieldset className="grid gap-2"><legend className="mb-1.5 text-sm font-medium">Size</legend>{live.map((x) => <label key={x.id} className={row}><input type="radio" name="size" className="size-5 accent-[#c4231b]" checked={v === x.id} onChange={() => setV(x.id)} /><span className="flex-1">{x.name}</span><span className="num">{money(x.price)}</span></label>)}</fieldset>}
        {p.addons.length > 0 && <fieldset className="grid gap-2"><legend className="mb-1.5 text-sm font-medium">Extras</legend>{p.addons.map(({ addon: a }) => <label key={a.id} className={row}><input type="checkbox" className="size-5 accent-[#c4231b]" checked={picked.includes(a.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, a.id] : picked.filter((x) => x !== a.id))} /><span className="flex-1">{a.name}</span><span className="num">+{money(a.price)}</span></label>)}</fieldset>}
        <Field label="Special request (optional)"><Input maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

function Checkout({ s, lines, setLines, money }: { s: Store; lines: CartLine[]; setLines: (l: CartLine[]) => void; money: (n: number) => string }) {
  const router = useRouter(), atTable = useSearchParams().get("table");
  const allowed = ORDER_TYPES.filter((t) => s.types[t]);
  const seated = s.tables.some((t) => t.id === atTable) && s.types.DINE_IN;
  const [f, setF] = useState({ type: (seated ? "DINE_IN" : s.types.TAKEAWAY ? "TAKEAWAY" : allowed[0]) as OrderType, tableId: seated ? atTable! : "", customerName: "", customerPhone: "", notes: "" });
  const [idempotencyKey, setKey] = useState(newKey), { busy, run } = useAction();
  // Editing the order after a failed send makes it a new order; retrying the same one never does.
  const set = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setKey(newKey()); };
  const change = (l: CartLine[]) => { setLines(l); setKey(newKey()); };
  const bill = cartBill(lines, { tax: s.tax });
  if (!lines.length) return <Empty title="Your order is empty">Close this and pick something from the menu.</Empty>;
  if (!allowed.length || !s.taking) return <Empty title="We are not taking orders right now">{s.closedMessage}</Empty>;
  return (
    <form className="space-y-5" onSubmit={(e) => {
      e.preventDefault();
      void run(() => api<{ token: string }>("/api/public/orders", "POST", { ...f, tableId: f.type === "DINE_IN" ? f.tableId : null, items: toItems(lines), idempotencyKey })).then((r) => { if (r) { setLines([]); router.push(`/order/track/${r.token}`); } });
    }}>
      <ul className="divide-y border-b">{lines.map((l) => (
        <li key={l.key} className="flex items-center gap-2 py-3">
          <span className="min-w-0 flex-1"><span className="block font-semibold">{l.name}{l.variant && `, ${l.variant}`}</span>{(l.addons.length > 0 || l.note) && <span className="block text-sm text-ink-2">{[...l.addons.map((a) => `+ ${a.name}`), l.note].filter(Boolean).join(", ")}</span>}<span className="num text-sm text-ink-2">{money((l.unitPrice + addonsPrice(l)) * l.quantity)}</span></span>
          <Button size="icon" aria-label={l.quantity === 1 ? `Remove ${l.name}` : `One less ${l.name}`} onClick={() => change(setQuantity(lines, l.key, l.quantity - 1))}>{l.quantity === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}</Button><span className="num w-7 text-center font-bold">{l.quantity}</span><Button size="icon" aria-label={`One more ${l.name}`} onClick={() => change(setQuantity(lines, l.key, l.quantity + 1))}><Plus className="size-4" /></Button>
        </li>))}</ul>
      <div role="radiogroup" aria-label="How would you like it?" className="grid grid-flow-col gap-1 rounded-xl border bg-raised p-1">{allowed.map((t) => <button key={t} type="button" role="radio" aria-checked={f.type === t} onClick={() => set({ type: t })} className={cn("h-12 rounded-lg font-semibold text-ink-2", f.type === t && "bg-ink text-bg")}>{TYPE_LABEL[t]}</button>)}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        {f.type === "DINE_IN" && <Field label="Table" className="sm:col-span-2"><Select required value={f.tableId} onChange={(e) => set({ tableId: e.target.value })}><option value="">Choose your table</option>{s.tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>}
        <Field label="Your name"><Input required maxLength={80} autoComplete="name" value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} /></Field>
        <Field label={f.type === "DINE_IN" ? "Phone (optional)" : "Phone"}><Input required={f.type !== "DINE_IN"} type="tel" autoComplete="tel" placeholder="03xx xxxxxxx" value={f.customerPhone} onChange={(e) => set({ customerPhone: e.target.value })} /></Field>
        <Field label="Special instructions (optional)" className="sm:col-span-2"><Input maxLength={300} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </div>
      <dl className="num space-y-1 rounded-xl border bg-raised p-4">
        <div className="flex justify-between"><dt>Items</dt><dd>{money(bill.subtotal)}</dd></div>{bill.taxAmount > 0 && <div className="flex justify-between"><dt>{s.tax?.name}{s.tax?.inclusive && " (included)"}</dt><dd>{money(bill.taxAmount)}</dd></div>}
        <div className="flex justify-between pt-1 text-xl font-extrabold"><dt>Total</dt><dd>{money(bill.total)}</dd></div><p className="pt-1 text-sm text-ink-2">Pay when you collect or finish your order.</p>
      </dl>
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Place order</Button>
    </form>
  );
}
