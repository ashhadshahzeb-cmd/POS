"use client";

import { useEffect, useState } from "react";
import { Page } from "@/components/shell";
import { Button, Card, DataTable, Empty, Input, Loading, PageHead, Tabs } from "@/components/ui";
import { useApi } from "@/lib/client";
import { dateTime } from "@/lib/format";

type Log = { id: string; summary: string; action: string; details: unknown; ip: string | null; createdAt: string; user: { name: string } | null };
type Err = { id: string; message: string; path: string | null; stack: string | null; createdAt: string };
export function Activity() {
  const [tab, setTab] = useState<"activity" | "errors">("activity"), [text, setText] = useState(""), [q, setQ] = useState(""), [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setQ(text); setPage(1); }, 250); return () => clearTimeout(t); }, [text]);
  const { data, error } = useApi<{ logs: Log[]; errors: Err[] }>(`/api/audit?tab=${tab}&page=${page}&q=${encodeURIComponent(q)}`), n = tab === "activity" ? data?.logs.length : data?.errors.length;
  return (
    <Page>
      <PageHead title="Activity log" />
      <div className="mb-4 flex flex-wrap gap-3"><Tabs value={tab} onChange={(t) => { setTab(t); setPage(1); }} options={[{ value: "activity", label: "Staff activity" }, { value: "errors", label: "System errors" }]} />{tab === "activity" && <Input className="max-w-xs" placeholder="Search activity" aria-label="Search activity" value={text} onChange={(e) => setText(e.target.value)} />}</div>
      <Card>{error ? <Empty title="The log could not load">{error.message}</Empty> : !data ? <Loading /> : tab === "activity" ? <DataTable rows={data.logs} id={(l) => l.id} empty="No activity matches" cols={[{ head: "When", cell: (l) => <span className="num whitespace-nowrap">{dateTime(l.createdAt)}</span> }, { head: "Who", cell: (l) => <span className="font-semibold">{l.user?.name ?? "Customer or system"}</span> }, { head: "What", cell: (l) => <Details title={l.summary} body={l.details ? JSON.stringify(l.details, null, 2) : null} note={/amount|total|cash|expected|value/i.test(JSON.stringify(l.details) ?? "") ? "Amounts here are in paisa (100 = Rs. 1)." : null} /> }]} />
        : <DataTable rows={data.errors} id={(e) => e.id} empty="No errors recorded" cols={[{ head: "When", cell: (e) => <span className="num whitespace-nowrap">{dateTime(e.createdAt)}</span> }, { head: "Where", cell: (e) => e.path }, { head: "Error", cell: (e) => <Details title={e.message} body={e.stack} note={null} /> }]} />}</Card>
      <div className="mt-3 flex justify-center gap-2"><Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button><Button size="sm" disabled={(n ?? 0) < 50} onClick={() => setPage(page + 1)}>Older</Button></div>
    </Page>
  );
}
function Details({ title, body, note }: { title: string; body: string | null; note: string | null }) {
  if (!body) return <>{title}</>;
  return <details><summary>{title}</summary>{note && <p className="mt-2 text-sm text-ink-2">{note}</p>}<pre className="scroll-thin mt-2 max-h-72 max-w-2xl overflow-auto rounded-lg bg-raised p-3 text-xs">{body}</pre></details>;
}
