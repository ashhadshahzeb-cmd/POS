"use client";

import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { api, useAction } from "@/lib/client";

export function PasswordForm() {
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const { busy, run } = useAction();
  const mismatch = f.again !== "" && f.again !== f.next;
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      if (mismatch) return;
      void run(() => api("/api/auth/password", "POST", { current: f.current, next: f.next })).then((r) => { if (r) location.href = "/login"; });
    }}>
      <Field label="Current password"><Input required type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
      <Field label="New password" hint="At least 8 characters"><Input required minLength={8} type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
      <Field label="New password again" error={mismatch ? "The two passwords do not match" : null}><Input required type="password" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} /></Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Change password</Button>
    </form>
  );
}
