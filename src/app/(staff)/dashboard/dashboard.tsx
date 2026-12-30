"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { RankChart, TimeChart } from "@/components/charts";
import { useSession } from "@/components/session";
import { Page } from "@/components/shell";
import { Card, Empty, Loading, PageHead } from "@/components/ui";
import { refresh, useApi, useLive } from "@/lib/client";
import { dayLabel, num } from "@/lib/format";

type Data = {
  day: string; orders: number; sales: number; average: number; refunds: number; expenses: number; cash: number; digital: number; inProgress: { count: number; value: number };
  counts: { pending: number; preparing: number; ready: number; completed: number; cancelled: number }; profit: { gross: number; net: number; missingCost: number } | null;
  best: { name: string; quantity: number; revenue: number }[]; trend: { date: string; total: number; orders: number }[]; lowStock: { id: string; name: string; quantity: number; minLevel: number; unit: string }[];
};
export function Dashboard() {
  const { money } = useSession();
  const { data: d, error } = useApi<Data>("/api/dashboard", { refreshInterval: 60_000 });
  useLive((m) => { if (m === "resync" || m.t !== "menu") void refresh("/api/dashboard"); });
  if (error) return <Empty title="The dashboard could not load">{error.message}</Empty>;
  if (!d) return <Loading />;
  const small: [string, string, string?][] = [["Orders", num(d.orders)], ["Average order", money(d.average)], ["Cash received", money(d.cash)], ["Card and digital received", money(d.digital)], ["Expenses", money(d.expenses)], ...(d.refunds ? [["Refunds", money(d.refunds)] as [string, string]] : []),
    ...(d.profit ? [["Gross profit", money(d.profit.gross)], ["Net profit", money(d.profit.net)]] as [string, string][] : [])];
  return (
    <Page>
      <PageHead title={`Today, ${dayLabel(d.day)}`} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="p-5">
          <p className="font-medium text-ink-2">Sales today</p>
          <p className="num wide text-4xl font-black sm:text-5xl">{money(d.sales)}</p>
          <p className="num mt-1 text-ink-2">{d.inProgress.count ? `${num(d.inProgress.count)} open orders worth ${money(d.inProgress.value)} are not counted yet` : "Counts orders once they are completed"}</p>
          <dl className="num mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-4 sm:grid-cols-4">{small.map(([k, v]) => <div key={k}><dt className="text-sm text-ink-2">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>)}</dl>
          {!!d.profit?.missingCost && <p className="mt-4 flex gap-2 rounded-lg bg-amber-soft p-3 text-sm text-amber"><TriangleAlert className="size-4 shrink-0" aria-hidden />Profit looks higher than it is: {d.profit.missingCost} order(s) contain items with no recipe or cost.</p>}
        </Card>
        <Card className="p-5">
          <h2 className="font-bold">Orders right now</h2>
          <dl className="num mt-2 divide-y">{([["Pending", d.counts.pending], ["Preparing", d.counts.preparing], ["Ready", d.counts.ready], ["Completed today", d.counts.completed], ["Cancelled today", d.counts.cancelled]] as const).map(([k, v]) => <div key={k} className="flex items-center justify-between py-2.5"><dt>{k}</dt><dd className="text-xl font-extrabold">{num(v)}</dd></div>)}</dl>
          <Link href="/orders" className="mt-2 inline-block font-semibold underline underline-offset-2">Open orders</Link>
        </Card>
        <Card className="min-w-0 p-5"><h2 className="mb-3 font-bold">Sales, last 14 days</h2>{d.trend.some((t) => t.total) ? <TimeChart rows={d.trend} x="date" y="total" label="Sales" money /> : <Empty title="No sales in the last 14 days">Completed orders will appear here.</Empty>}</Card>
        <Card className="p-5">
          <h2 className="font-bold">Low stock</h2>
          {d.lowStock.length ? <ul className="mt-2 divide-y">{d.lowStock.slice(0, 8).map((i) => <li key={i.id} className="flex justify-between gap-3 py-2"><span>{i.name}</span><span className="num font-semibold text-chilli">{num(i.quantity)} {i.unit}</span></li>)}</ul> : <p className="mt-2 text-ink-2">Nothing is below its minimum.</p>}
          {d.lowStock.length > 0 && <Link href="/inventory" className="mt-2 inline-block font-semibold underline underline-offset-2">{d.lowStock.length > 8 ? `See all ${d.lowStock.length}` : "Open inventory"}</Link>}
        </Card>
        <Card className="min-w-0 p-5 lg:col-span-2"><h2 className="mb-3 font-bold">Best sellers today, units sold</h2>{d.best.length ? <RankChart rows={d.best} x="name" y="quantity" label="Units sold" money={false} /> : <Empty title="No sales yet today" />}</Card>
      </div>
    </Page>
  );
}
