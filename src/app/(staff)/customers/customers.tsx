"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { Page } from "@/components/shell";
import { Button, Card, DataTable, Dialog, Empty, Field, Input, Loading, PageHead, Textarea } from "@/components/ui";
import { api, refresh, useAction, useApi } from "@/lib/client";
import { dateTime } from "@/lib/format";

type Customer = { id: string; name: string | null; phone: string; address: string | null; area: string | null; notes: string | null; orders: number; spent: number; lastOrder: string | null };
export function Customers() {
  const { money } = useSession(), [text, setText] = useState(""), [q, setQ] = useState(""), [edit, setEdit] = useState<Customer | null>(null);
  useEffect(() => { const t = setTimeout(() => setQ(text), 250); return () => clearTimeout(t); }, [text]);
  const { data, error } = useApi<{ customers: Customer[] }>(`/api/customers?q=${encodeURIComponent(q)}`);
  return (
    <Page>
      <PageHead title="Customers" /><Input className="mb-4 max-w-sm" placeholder="Search by name or phone" aria-label="Search customers" value={text} onChange={(e) => setText(e.target.value)} />
      <Card>{error ? <Empty title="Customers could not load">{error.message}</Empty> : !data ? <Loading /> : <DataTable rows={data.customers} id={(c) => c.id} onRow={setEdit} empty="Customers appear here after they order with a phone number" cols={[{ head: "Name", cell: (c) => <span className="font-semibold">{c.name ?? "No name"}</span> }, { head: "Phone", cell: (c) => <span className="num">{c.phone}</span> }, { head: "Address", cell: (c) => [c.address, c.area].filter(Boolean).join(", ") }, { head: "Orders", right: true, cell: (c) => c.orders }, { head: "Spent", right: true, cell: (c) => money(c.spent) }, { head: "Last order", cell: (c) => c.lastOrder && <span className="num whitespace-nowrap">{dateTime(c.lastOrder)}</span> }]} />}</Card>
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit?.phone ?? ""}>{edit && <Form c={edit} onDone={() => { setEdit(null); void refresh("/api/customers"); }} />}</Dialog>
    </Page>
  );
}
function Form({ c, onDone }: { c: Customer; onDone: () => void }) {
  const { busy, run } = useAction(), [f, setF] = useState({ name: c.name ?? "", address: c.address ?? "", area: c.area ?? "", notes: c.notes ?? "" });
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(`/api/customers/${c.id}`, "PATCH", f), "Saved").then((r) => r && onDone()); }}><Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Address"><Textarea value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field><Field label="Area"><Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} /></Field><Field label="Notes"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field><Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Save</Button></form>;
}
