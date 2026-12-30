"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Button, Dialog, Field, Input, MoneyInput, Select } from "@/components/ui";
import { useApi } from "@/lib/client";
import { toMinor } from "@/lib/money";

export type Method = { id: string; name: string; kind: "CASH" | "CARD" | "BANK" | "WALLET" | "OTHER" };
export type PayLine = { methodId: string; amount: number; tendered?: number | null; reference?: string | null };

/** Notes a customer is likely to hand over for this amount. */
export function quickCash(due: number) {
  const out = new Set([due]);
  for (const note of [500, 1000, 5000].map(toMinor)) out.add(Math.ceil(due / note) * note);
  return [...out].sort((a, b) => a - b).slice(0, 4);
}

export function PayDialog({ open, onClose, due, methods, busy, onPay, title = "Take payment" }: {
  open: boolean; onClose: () => void; due: number; methods: Method[]; busy: boolean; onPay: (lines: PayLine[]) => void; title?: string;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title} description="Split between methods, or take part of the amount now.">
      {open && methods.length > 0 && <PayForm due={due} methods={methods} busy={busy} onPay={onPay} />}
    </Dialog>
  );
}

/** With `full`, that is the button's text and the whole balance has to be paid. */
export function PayForm({ due, methods, busy, onPay, full }: { due: number; methods: Method[]; busy: boolean; onPay: (lines: PayLine[]) => void; full?: string }) {
  const { money, currency } = useSession();
  const [lines, setLines] = useState<{ key: number; methodId: string; amount: number | null; tendered: number | null; reference: string }[]>([{ key: 0, methodId: methods[0].id, amount: due, tendered: null, reference: "" }]);
  const kind = (id: string) => methods.find((m) => m.id === id)?.kind;
  const sum = lines.reduce((s, l) => s + (l.amount ?? 0), 0), left = due - sum;
  const change = lines.reduce((s, l) => s + (kind(l.methodId) === "CASH" && l.tendered != null ? Math.max(0, l.tendered - (l.amount ?? 0)) : 0), 0);
  const short = lines.some((l) => kind(l.methodId) === "CASH" && l.tendered != null && l.tendered < (l.amount ?? 0));
  const set = (key: number, p: Partial<(typeof lines)[number]>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  /** The other line follows along, so typing the cash part leaves the rest on the second method. */
  const setAmount = (key: number, amount: number | null) => setLines((ls) => {
    const next = ls.map((l) => (l.key === key ? { ...l, amount } : l)), last = next.length - 1, at = next.findIndex((l) => l.key === key);
    const other = at < last ? last : full && next.length === 2 ? 0 : -1;
    if (other < 0) return next;
    const rest = due - next.reduce((s, l, i) => s + (i === other ? 0 : l.amount ?? 0), 0);
    return next.map((l, i) => (i === other ? { ...l, amount: Math.max(0, rest) } : l));
  });
  const split = () => {
    const used = lines.map((l) => l.methodId), free = methods.filter((m) => !used.includes(m.id));
    const method = (kind(lines[0].methodId) === "CASH" ? free.find((m) => m.kind === "BANK") : free.find((m) => m.kind === "CASH")) ?? free[0] ?? methods[0];
    const line = { key: Date.now(), methodId: method.id, tendered: null, reference: "" };
    // With the whole amount still on one method, clear it so the first part can be typed in. The new key puts the cursor there.
    setLines(left <= 0 && lines.length === 1 ? [{ ...lines[0], key: Date.now() + 1, amount: null, tendered: null }, { ...line, amount: due }] : [...lines, { ...line, amount: Math.max(0, left) }]);
  };
  const drop = (key: number) => setLines((ls) => {
    const next = ls.filter((l) => l.key !== key);
    return next.length === 1 && full ? [{ ...next[0], amount: due, tendered: null }] : next;
  });
  const unfilled = lines.length > 1 && lines.some((l) => !l.amount);
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      onPay(lines.filter((l) => l.amount).map((l) => ({ methodId: l.methodId, amount: l.amount!, tendered: kind(l.methodId) === "CASH" ? l.tendered : null, reference: l.reference || null })));
    }}>
      <p className="flex items-baseline justify-between"><span className="text-ink-2">Balance due</span><span className="num text-2xl font-extrabold">{money(due)}</span></p>
      {lines.map((l, i) => (
        <div key={l.key} className="space-y-3 rounded-xl border bg-raised p-3">
          <div className="flex items-end gap-2">
            <Field label="Method" className="min-w-0 flex-1"><Select value={l.methodId} onChange={(e) => set(l.key, { methodId: e.target.value, tendered: null })}>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            <Field label="Amount" className="min-w-0 flex-1"><MoneyInput prefix={currency} value={l.amount} autoFocus={lines.length > 1 && i === 0} onChange={(amount) => setAmount(l.key, amount)} /></Field>
            {lines.length > 1 && <Button variant="ghost" size="icon" aria-label={`Remove payment ${i + 1}`} onClick={() => drop(l.key)}><Trash2 className="size-5" /></Button>}
          </div>
          {kind(l.methodId) === "CASH" ? (
            <div>
              <Field label="Cash received" hint="Leave blank for the exact amount"><MoneyInput prefix={currency} value={l.tendered} onChange={(tendered) => set(l.key, { tendered })} /></Field>
              <div className="mt-2 flex flex-wrap gap-2">{quickCash(l.amount ?? 0).map((q) => <Button key={q} size="sm" onClick={() => set(l.key, { tendered: q })}>{money(q)}</Button>)}</div>
            </div>
          ) : <Field label="Reference" hint="Transaction or slip number, if you have one"><Input maxLength={60} value={l.reference} onChange={(e) => set(l.key, { reference: e.target.value })} /></Field>}
        </div>
      ))}
      {lines.length < Math.min(6, methods.length) && <Button className="w-full" onClick={split}><Plus className="size-4" />{lines.length === 1 ? "Split payment, for example cash and bank" : "Add another method"}</Button>}
      <dl className="num space-y-1">
        {change > 0 && <div className="flex justify-between text-lg font-bold"><dt>Change to give</dt><dd>{money(change)}</dd></div>}
        {unfilled && <p className="text-ink-2">Enter an amount for each method, or remove the one you do not need.</p>}
        {left > 0 && sum > 0 && <div className="flex justify-between text-amber"><dt>Still owed after this</dt><dd>{money(left)}</dd></div>}
        {left < 0 && <p className="text-chilli" role="alert">That is {money(-left)} more than the balance due.</p>}
        {short && <p className="text-chilli" role="alert">The cash received is less than the amount being paid.</p>}
      </dl>
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy} disabled={sum <= 0 || left < 0 || short || unfilled || (!!full && left > 0)}>{full ?? `Record ${money(sum)}`}</Button>
    </form>
  );
}
export const useMethods = () => useApi<Method[]>("/api/payment-methods").data ?? [];
