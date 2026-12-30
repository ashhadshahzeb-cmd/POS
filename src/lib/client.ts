"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useSWR, { mutate, type SWRConfiguration } from "swr";
import { toast } from "sonner";

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public permission?: string) { super(message); }
}

export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));

type Approver = (permission: string, why: string) => Promise<string | null>;
let askManager: Approver | null = null;
/** The approval dialog registers itself here so any request can ask a manager to step in. */
export const setApprover = (a: Approver | null) => { askManager = a; };

async function send(path: string, init: RequestInit) {
  let res: Response;
  try { res = await fetch(path, init); } catch { throw new ApiError("Cannot reach the server. Check the connection and try again.", 0, "OFFLINE"); }
  const data = await res.json().catch(() => null);
  if (res.ok) return data;
  throw new ApiError(data?.error ?? "Something went wrong.", res.status, data?.code, data?.permission);
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const approvals: string[] = [];
  for (;;) {
    try {
      return (await send(path, {
        method,
        headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(approvals.length ? { "x-approval": approvals.join(",") } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      })) as T;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.code === "SIGNED_OUT" && !location.pathname.startsWith("/login")) location.href = "/login";
      if (e.code !== "APPROVAL_REQUIRED" || !askManager || !e.permission || approvals.length >= 4) throw e;
      const token = await askManager(e.permission, e.message);
      if (!token) throw new ApiError("Not approved. Nothing was changed.", 403, "DECLINED");
      approvals.push(token);
    }
  }
}
export async function upload(file: File, use: "product" | "logo" | "expense") {
  const form = new FormData();
  form.set("file", file);
  return (await send(`/api/media?use=${use}`, { method: "POST", body: form })) as { id: string; mime: string };
}

export const useApi = <T,>(path: string | null, opts?: SWRConfiguration) =>
  useSWR<T, ApiError>(path, (p: string) => api<T>(p), { revalidateOnFocus: true, keepPreviousData: true, shouldRetryOnError: (e: ApiError) => e.status === 0 || e.status >= 500 && e.code !== "NO_DATABASE", ...opts });

/** Refetches every loaded request whose address starts with one of these. */
export const refresh = (...prefixes: string[]) => mutate((k) => typeof k === "string" && prefixes.some((p) => k.startsWith(p)));

/** Wraps a save: shows progress, reports errors, and ignores taps while one is running. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, done?: string): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try {
      const r = await fn();
      if (done) toast.success(done);
      return r;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
      return undefined;
    } finally { running.current = false; setBusy(false); }
  }, []);
  return { busy, run };
}

export type LiveMessage = { t: "order" | "menu" | "settings" | "stock" | "cash"; id?: string; status?: string; isNew?: boolean };
/** Subscribes to live updates. After a dropped connection it reports a resync so nothing is missed. */
export function useLive(on: (m: LiveMessage | "resync") => void) {
  const [online, setOnline] = useState(true);
  const handler = useRef(on);
  useEffect(() => { handler.current = on; });
  useEffect(() => {
    let es: EventSource | null = null, timer: ReturnType<typeof setTimeout>, closed = false, dropped = false;
    const open = () => {
      es = new EventSource("/api/events");
      es.onopen = () => { setOnline(true); if (dropped) handler.current("resync"); dropped = false; };
      es.onmessage = (e) => handler.current(JSON.parse(e.data) as LiveMessage);
      es.onerror = () => {
        dropped = true;
        setOnline(false);
        if (es?.readyState === EventSource.CLOSED && !closed) { clearTimeout(timer); timer = setTimeout(open, 5000); }
      };
    };
    open();
    return () => { closed = true; clearTimeout(timer); es?.close(); };
  }, []);
  return online;
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
