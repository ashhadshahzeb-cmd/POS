"use client";

import { Bell, BellOff, Flag, Printer, Undo2, WifiOff } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { showSlip } from "@/components/orders/print";
import { useSession } from "@/components/session";
import { StatusTag, TypeMark } from "@/components/status";
import { Button, Empty, Loading, Tabs, Tag } from "@/components/ui";
import { api, refresh, useAction, useApi, useLive, useNow } from "@/lib/client";
import { cn, timeOnly } from "@/lib/format";
import { kitchenNext, ORDER_TYPES, TYPE_LABEL, type OrderStatus, type OrderType } from "@/lib/workflow";

type Item = { id: string; productName: string; variantName: string | null; quantity: number; note: string | null; round: number; preparedAt: string | null; voidedAt: string | null; addons: { name: string }[] };
type Ticket = { id: string; orderNumber: string; type: OrderType; source: string; status: OrderStatus; isPriority: boolean; notes: string | null; customerName: string | null; placedAt: string; readyAt: string | null; table: { name: string } | null; items: Item[] };
type Data = { orders: Ticket[]; now: string; delayMinutes: number; sound: boolean };

/** Two rising notes, made in the browser so there is no sound file to load. */
function chime(ctx: AudioContext) {
  [0, 0.18, 0.5, 0.68].forEach((at, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.frequency.value = i % 2 ? 1175 : 880;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.32);
  });
}

export function Kitchen() {
  const { can } = useSession();
  const [view, setView] = useState<"active" | "done">("active"), [type, setType] = useState<OrderType | "ALL">("ALL");
  const { data, error } = useApi<Data>(`/api/kitchen?view=${view}`, { refreshInterval: 20_000, keepPreviousData: false });
  const audio = useRef<AudioContext | null>(null);
  const [sound, setSound] = useState(false);
  const online = useLive((m) => {
    if (m === "resync" || m.t === "order") void refresh("/api/kitchen");
    if (m !== "resync" && m.t === "order" && m.isNew && audio.current && data?.sound !== false) chime(audio.current);
  });
  const { busy, run } = useAction();
  const now = useNow();
  const [skew, setSkew] = useState(0);
  // Kitchen tablets often have the wrong clock, so timers run on the server's time.
  useEffect(() => { if (data) setSkew(new Date(data.now).getTime() - Date.now()); }, [data]); // eslint-disable-line react-hooks/set-state-in-effect

  const toggleSound = async () => {
    if (sound) { await audio.current?.close(); audio.current = null; return setSound(false); }
    audio.current = new AudioContext();
    await audio.current.resume();
    chime(audio.current);
    setSound(true);
  };
  const orders = useMemo(() => (data?.orders ?? []).filter((o) => type === "ALL" || o.type === type), [data, type]);
  const move = (id: string, status: OrderStatus) => run(async () => { await api(`/api/orders/${id}/status`, "POST", { status }); await refresh("/api/kitchen"); });
  const of = (t: OrderType) => (data?.orders ?? []).filter((o) => o.type === t).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b bg-surface p-3">
        <Tabs value={view} onChange={setView} options={[{ value: "active", label: "Active" }, { value: "done", label: "Done" }]} />
        <Tabs value={type} onChange={setType} options={[{ value: "ALL", label: "All" }, ...ORDER_TYPES.map((t) => ({ value: t, label: `${TYPE_LABEL[t]}${of(t) ? ` ${of(t)}` : ""}` }))]} />
        <span className="flex-1" />
        {!online && <Tag tone="amber"><WifiOff className="size-3.5" aria-hidden />Reconnecting</Tag>}
        <Button variant={sound ? "outline" : "primary"} onClick={() => void toggleSound()}>{sound ? <Bell className="size-4" /> : <BellOff className="size-4" />}{sound ? "Sound on" : "Turn on sound"}</Button>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3">
        {error ? <Empty title="Orders could not load">{error.message}</Empty> : !data ? <Loading /> : !orders.length ? <Empty title={view === "active" ? "No orders waiting" : "Nothing finished yet"}>{view === "active" && "New orders appear here by themselves."}</Empty> : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] items-start gap-3">
            {orders.map((o) => {
              const mins = Math.max(0, Math.floor((now + skew - new Date(o.placedAt).getTime()) / 60_000));
              const late = view === "active" && o.status !== "READY" && mins >= data.delayMinutes, next = kitchenNext(o.status);
              return (
                <li key={o.id} className={cn("overflow-hidden rounded-xl border-2 bg-surface", late ? "border-[#c4231b]" : o.status === "PENDING" ? "border-crust" : "border-line")}>
                  <div className={cn("flex items-start justify-between gap-2 px-3.5 py-2.5", late ? "bg-[#c4231b] text-white" : o.status === "PENDING" ? "bg-crust text-on-crust" : "bg-raised")}>
                    <div><p className="num text-xl leading-tight font-black">{o.orderNumber}</p><p className="text-sm font-semibold [&_svg]:text-current"><TypeMark type={o.type} table={o.table?.name} />{o.customerName && `, ${o.customerName}`}</p></div>
                    <div className="num text-right">{view === "active" ? <><p className="text-xl leading-tight font-black">{mins} min</p><p className="text-sm font-semibold">{late ? "Late" : timeOnly(o.placedAt)}</p></> : <p className="text-sm font-semibold">{timeOnly(o.placedAt)}</p>}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 px-3.5 pt-2.5"><StatusTag status={o.status} />{o.isPriority && <Tag tone="chilli"><Flag className="size-3.5" aria-hidden />Priority</Tag>}{o.source === "ONLINE" && <Tag>Online</Tag>}</div>
                  <ul className="space-y-2 px-3.5 py-3">
                    {o.items.map((i) => (
                      <li key={i.id} className={cn("flex gap-2.5 text-lg leading-snug", i.voidedAt ? "text-chilli line-through" : i.preparedAt && o.status !== "READY" && view === "active" && "text-ink-2")}>
                        <span className="num min-w-7 font-black">{i.quantity}×</span>
                        <span className="min-w-0"><span className="font-bold">{i.productName}{i.variantName && `, ${i.variantName}`}</span>
                          {i.voidedAt ? <span className="ml-1.5 inline-block text-sm font-bold no-underline">Removed</span> : i.preparedAt && o.status !== "READY" && view === "active" ? <span className="ml-1.5 text-sm">done</span> : i.round > 1 && view === "active" && <Tag tone="amber" className="ml-1.5">Added</Tag>}
                          {i.addons.length > 0 && <span className="block text-base">+ {i.addons.map((a) => a.name).join(", ")}</span>}{i.note && <span className="block text-base font-semibold text-amber">{i.note}</span>}</span>
                      </li>
                    ))}
                  </ul>
                  {o.notes && <p className="mx-3.5 mb-3 rounded-lg bg-amber-soft px-3 py-2 font-semibold text-amber">{o.notes}</p>}
                  <div className="flex gap-2 border-t p-2.5">
                    {next && can("kitchen.update") && <Button variant={next === "READY" ? "dark" : "primary"} size="lg" className="flex-1" busy={busy} onClick={() => void move(o.id, next)}>{{ ACCEPTED: "Accept", PREPARING: "Start preparing", READY: "Ready" }[next as "READY"]}</Button>}
                    {o.status === "READY" && can("kitchen.update") && <Button size="lg" className="flex-1" busy={busy} onClick={() => void move(o.id, "PREPARING")}><Undo2 className="size-5" />Back to preparing</Button>}
                    <Button size="icon" className="size-14" aria-label={`Print kitchen ticket ${o.orderNumber}`} onClick={() => showSlip(o.id, ["kitchen"])}><Printer /></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
