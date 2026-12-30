"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Dialog, Field, Input } from "@/components/ui";
import { api, setApprover, useAction } from "@/lib/client";
import { money as fmt } from "@/lib/money";
import type { Permission } from "@/lib/permissions";
import type { OrderStatus } from "@/lib/workflow";

export type SessionInfo = { id: string; name: string; role: string; permissions: string[]; currency: string; timezone: string; day: string; labels: Record<OrderStatus, string>; brand: { name: string; logoId: string | null } };
const Ctx = createContext<SessionInfo | null>(null);

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession needs SessionProvider");
  return { ...s, can: (p: Permission) => s.permissions.includes(p), money: (n: number) => fmt(n, s.currency) };
}

export function SessionProvider({ value, children }: { value: SessionInfo; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}<ApprovalDialog /></Ctx.Provider>;
}

/** Appears when an action needs a manager, who signs in here to approve just that action. */
function ApprovalDialog() {
  const [ask, setAsk] = useState<{ permission: string; why: string } | null>(null);
  const resolve = useRef<(t: string | null) => void>(() => {});
  const [form, setForm] = useState({ username: "", password: "" });
  const { busy, run } = useAction();
  useEffect(() => {
    setApprover((permission, why) => new Promise((r) => { resolve.current = r; setForm({ username: "", password: "" }); setAsk({ permission, why }); }));
    return () => setApprover(null);
  }, []);
  const finish = (t: string | null) => { setAsk(null); resolve.current(t); };
  return (
    <Dialog open={!!ask} onClose={() => finish(null)} title="Manager approval" description={ask?.why} size="sm">
      <form className="space-y-4" autoComplete="off" onSubmit={(e) => {
        e.preventDefault();
        void run(() => api<{ token: string }>("/api/auth/approve", "POST", { ...form, permission: ask!.permission })).then((r) => r && finish(r.token));
      }}>
        <Field label="Manager username"><Input required autoFocus autoCapitalize="none" autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
        <Field label="Manager password"><Input required type="password" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Button type="submit" variant="primary" size="lg" busy={busy} className="w-full">Approve</Button>
      </form>
    </Dialog>
  );
}
