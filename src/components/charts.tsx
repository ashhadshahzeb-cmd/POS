"use client";

import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSession } from "./session";
import { dayLabel, moneyCompact, num } from "@/lib/format";

type Row = Record<string, string | number | null>;
type P = { rows: Row[]; x: string; y: string; label: string; money: boolean };
const tick = { fill: "var(--ink-2)", fontSize: 13 };

function Tip({ active, payload, x, y, label, show }: { active?: boolean; payload?: readonly { payload?: Row }[]; x: string; y: string; label: string; show: (n: number) => string }) {
  const r = payload?.[0]?.payload;
  if (!active || !r) return null;
  return <div className="rounded-lg border bg-surface px-3 py-2 text-sm shadow-lg"><p className="font-semibold">{date(r[x])}</p><p className="num">{label}: {show(Number(r[y]))}</p></div>;
}
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? dayLabel(String(v)) : String(v ?? ""));

/** One measure over time. */
export function TimeChart({ rows, x, y, label, money }: P) {
  const s = useSession(), show = (n: number) => (money ? s.money(n) : num(n));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey={x} tickFormatter={date} tick={tick} tickLine={false} axisLine={{ stroke: "var(--line)" }} minTickGap={18} />
        <YAxis tickFormatter={(n: number) => (money ? moneyCompact(n) : num(n))} tick={tick} tickLine={false} axisLine={false} width={52} allowDecimals={false} />
        <Tooltip cursor={{ fill: "var(--raised)" }} content={(p) => <Tip active={p.active} payload={p.payload as never} x={x} y={y} label={label} show={show} />} />
        <Bar dataKey={y} fill="var(--chart)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
/** One measure compared between names, with the value at the end of each bar. */
export function RankChart({ rows, x, y, label, money }: P) {
  const s = useSession(), show = (n: number) => (money ? s.money(n) : num(n));
  return (
    <ResponsiveContainer width="100%" height={Math.max(90, rows.length * 38 + 10)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 92, left: 0, bottom: 0 }} accessibilityLayer>
        <XAxis type="number" hide domain={[0, "dataMax"]} />
        <YAxis type="category" dataKey={x} tick={{ ...tick, fill: "var(--ink)" }} tickLine={false} axisLine={{ stroke: "var(--line)" }} width={140} />
        <Tooltip cursor={{ fill: "var(--raised)" }} content={(p) => <Tip active={p.active} payload={p.payload as never} x={x} y={y} label={label} show={show} />} />
        <Bar dataKey={y} fill="var(--chart)" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}><LabelList dataKey={y} position="right" formatter={(v) => show(Number(v))} fill="var(--ink)" fontSize={13} /></Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
