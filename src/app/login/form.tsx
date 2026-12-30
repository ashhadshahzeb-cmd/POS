"use client";

import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/client";

export function LoginForm() {
  const [f, setF] = useState({ username: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError(null);
      try { location.href = (await api<{ home: string }>("/api/auth/login", "POST", f)).home; }
      catch (x) { setError(x instanceof ApiError ? x.message : "Something went wrong."); setBusy(false); }
    }}>
      <Field label="Username"><Input required autoFocus autoCapitalize="none" autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
      <Field label="Password"><Input required type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
      {error && <p className="text-sm text-chilli" role="alert">{error}</p>}
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Sign in</Button>
    </form>
  );
}
