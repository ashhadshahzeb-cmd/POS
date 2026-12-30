"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Button, Dialog, Field, Input } from "@/components/ui";
import { api, refresh, useAction } from "@/lib/client";
import type { Detail } from "./order-dialog";

const REASONS = ["Customer asked to remove it", "Wrong item", "Not served"];
export const canRemove = (o: Detail, can: (p: "orders.edit") => boolean) => ["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(o.status) && can("orders.edit");

/** Takes an item off a placed order. `ids` holds every row behind one line of the bill. */
export function RemoveDialog({ o, ids, onClose }: { o: Detail; ids: string[] | null; onClose: () => void }) {
  return <Dialog open={!!ids} onClose={onClose} title="Remove item" size="sm">{ids && <RemoveForm key={ids.join()} o={o} ids={ids} onClose={onClose} />}</Dialog>;
}

function RemoveForm({ o, ids, onClose }: { o: Detail; ids: string[]; onClose: () => void }) {
  const { money } = useSession();
  const { busy, run } = useAction();
  const rows = o.items.filter((i) => ids.includes(i.id) && !i.voidedAt), max = rows.reduce((n, i) => n + i.quantity, 0);
  const [picked, setQuantity] = useState(1), [reason, setReason] = useState(REASONS[0]);
  if (!rows.length) return <p className="py-4 text-center text-ink-2">This item was already removed.</p>;
  const quantity = Math.min(picked, max), first = rows[0];
  const cooking = o.status === "PREPARING" || o.status === "READY";
  const fresh = cooking ? 0 : rows.filter((i) => !i.preparedAt).reduce((n, i) => n + i.quantity, 0), wasted = Math.max(0, quantity - fresh);
  const save = () => run(async () => {
    try { await api(`/api/orders/${o.id}/items/${first.id}/void`, "POST", { quantity, reason, expectedQuantity: max, alsoItemIds: rows.slice(1).map((i) => i.id) }); }
    catch (e) { void refresh(`/api/orders/${o.id}`); throw e; }
    await refresh("/api/orders", "/api/pos", "/api/kitchen", "/api/dashboard");
    onClose();
  }, `${quantity} × ${first.productName} removed`);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p className="flex justify-between gap-3 font-semibold"><span>{first.productName}{first.variantName && `, ${first.variantName}`}</span><span className="num">{money(-(first.unitPrice + first.addonsPrice) * quantity)}</span></p>
      {max > 1 && <div className="flex items-center gap-3"><Button size="icon" aria-label="Fewer" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)}><Minus className="size-4" /></Button><span className="num text-lg font-bold">{quantity} of {max}</span><Button size="icon" aria-label="More" disabled={quantity >= max} onClick={() => setQuantity(quantity + 1)}><Plus className="size-4" /></Button><Button size="sm" className="ml-auto" disabled={quantity === max} onClick={() => setQuantity(max)}>All</Button></div>}
      <div>
        <Field label="Reason"><Input required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="mt-2 flex flex-wrap gap-2">{REASONS.map((r) => <Button key={r} size="sm" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</Button>)}</div>
      </div>
      <p className="text-sm text-ink-2">{wasted === 0 ? "The kitchen has not started this, so no stock is used." : `The kitchen has started ${wasted === quantity ? "this" : `${wasted} of these`}, so the ingredients are recorded as wastage.`}</p>
      <Button type="submit" variant="danger" size="lg" className="w-full" busy={busy}>Remove from the bill</Button>
    </form>
  );
}
