"use client";

import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { OrderDialog } from "@/components/orders/order-dialog";
import { useSession } from "@/components/session";
import { Page } from "@/components/shell";
import { PayTag, StatusTag, TypeMark, type PayStatus } from "@/components/status";
import { Button, Card, DataTable, Input, Loading, PageHead, Select, Tabs, Tag } from "@/components/ui";
import { refresh, useApi, useLive } from "@/lib/client";
import { dateTime } from "@/lib/format";
import { ORDER_TYPES, PAY_LABEL, TYPE_LABEL, type OrderStatus, type OrderType } from "@/lib/workflow";

type Row = { id: string; orderNumber: string; type: OrderType; source: string; status: OrderStatus; paymentStatus: PayStatus; customerName: string | null; customerPhone: string | null; total: number; paidTotal: number; placedAt: string; table: { name: string } | null; cashier: { name: string } | null; _count: { items: number } };
const SIZE = 30;

export function Orders() {
  const s = useSession();
  const [f, setF] = useState({ q: "", from: "", to: "", type: "", status: "OPEN", payment: "", page: 1 });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setF((x) => (x.q === q ? x : { ...x, q, page: 1 })), 250); return () => clearTimeout(t); }, [q]);
  const { data, error } = useApi<{ total: number; rows: Row[] }>(`/api/orders?${new URLSearchParams({ ...f, page: String(f.page), pageSize: String(SIZE) })}`);
  useLive((m) => { if (m === "resync" || m.t === "order") void refresh("/api/orders"); });
  const set = (p: Partial<typeof f>) => setF({ ...f, page: 1, ...p });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / SIZE));
  return (
    <Page>
      <PageHead title="Orders" />
      <div className="mb-4 space-y-3">
        <Tabs value={f.status} onChange={(status) => set({ status })} options={[{ value: "OPEN", label: "Open" }, { value: "", label: "All" }, ...(["PENDING", "PREPARING", "READY", "COMPLETED", "CANCELLED"] as const).map((v) => ({ value: v as string, label: s.labels[v] }))]} />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-[minmax(200px,1fr)_repeat(4,170px)]">
          <span className="relative col-span-2 md:col-span-4 xl:col-span-1"><Search className="absolute top-3 left-3 size-5 text-ink-2" aria-hidden /><Input className="pl-10" placeholder="Order number, name or phone" aria-label="Search orders" value={q} onChange={(e) => setQ(e.target.value)} /></span>
          <Select aria-label="Order type" value={f.type} onChange={(e) => set({ type: e.target.value })}><option value="">Any type</option>{ORDER_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</Select>
          <Select aria-label="Payment" value={f.payment} onChange={(e) => set({ payment: e.target.value })}><option value="">Any payment</option>{Object.entries(PAY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Input type="date" aria-label="From date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          <Input type="date" aria-label="To date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </div>
      <Card>
        {error ? <p className="p-8 text-center text-chilli">{error.message}</p> : !data ? <Loading /> : (
          <DataTable rows={data.rows} id={(r) => r.id} onRow={(r) => setOpen(r.id)} empty="No orders match" cols={[
            { head: "Order", cell: (r) => <span className="font-semibold whitespace-nowrap">{r.orderNumber}{r.source === "ONLINE" && <Tag tone="sky" className="ml-2">Online</Tag>}</span> },
            { head: "Placed", cell: (r) => <span className="num whitespace-nowrap">{dateTime(r.placedAt, s.timezone)}</span> },
            { head: "Type", cell: (r) => <TypeMark type={r.type} table={r.table?.name} /> },
            { head: "Customer", cell: (r) => <>{r.customerName ?? <span className="text-ink-2">Walk-in</span>}{r.customerPhone && <span className="num block text-sm text-ink-2">{r.customerPhone}</span>}</> },
            { head: "Status", cell: (r) => <StatusTag status={r.status} /> }, { head: "Payment", cell: (r) => <PayTag status={r.paymentStatus} /> },
            { head: "Total", right: true, cell: (r) => <span className="font-semibold">{s.money(r.total)}</span> },
          ]} />
        )}
      </Card>
      {pages > 1 && <div className="mt-4 flex items-center justify-center gap-3"><Button size="icon" aria-label="Previous page" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}><ChevronLeft /></Button><span className="num">Page {f.page} of {pages}</span><Button size="icon" aria-label="Next page" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}><ChevronRight /></Button></div>}
      <OrderDialog id={open} onClose={() => setOpen(null)} />
    </Page>
  );
}
