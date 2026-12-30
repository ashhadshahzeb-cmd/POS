"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/client";
import type { ReceiptKind } from "@/server/receipts";

type Size = "58" | "80" | "a4";
/**
 * Each thermal receipt gets its own page exactly as long as its content, so the cutter does not
 * feed blank paper and two receipts printed together come out as two slips.
 */
export function PrintJob({ orderId, kinds, size, auto, embed, margin, children }: { orderId: string; kinds: ReceiptKind[]; size: Size; auto: boolean; embed: boolean; margin: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [css, setCss] = useState("");
  const printed = useRef(false);

  useEffect(() => {
    const measure = async () => {
      await document.fonts.ready;
      const papers = [...(box.current?.querySelectorAll<HTMLElement>("[data-receipt]") ?? [])];
      await Promise.all(papers.flatMap((p) => [...p.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))));
      setCss(size === "a4" ? "@page { size: A4; margin: 14mm; }" : papers.map((p) => {
        const mm = Math.ceil((p.getBoundingClientRect().height * 25.4) / 96) + 4;
        return `@page ${p.dataset.receipt} { size: ${size}mm ${Math.max(mm, Number(size) + 1)}mm; margin: 0; } [data-receipt="${p.dataset.receipt}"] { page: ${p.dataset.receipt}; }`;
      }).join("\n"));
    };
    void measure();
  }, [size]);

  const print = () => { void api(`/api/orders/${orderId}/receipt`, "POST", { kinds, size }).catch(() => {}); window.print(); };
  // A timer, not an animation frame: browsers pause frames in a page they consider hidden, and the slip would never print.
  useEffect(() => {
    if (!css || !auto || printed.current) return;
    const t = setTimeout(() => { printed.current = true; print(); }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prints once, when the page size is known
  }, [css, auto]);
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.origin === location.origin && e.data === "pb-print") print(); };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  });

  return (
    <div className="min-h-dvh bg-neutral-200 py-4 text-black print:bg-white print:p-0" style={{ colorScheme: "light" }}>
      <style>{css}</style>
      {!auto && !embed && (
        <div className="mb-5 flex flex-wrap items-center justify-center gap-2 print:hidden">
          {(["58", "80", "a4"] as const).map((s) => <a key={s} href={`?kinds=${kinds.join(",")}&size=${s}`} className={`grid h-11 place-items-center rounded-lg border px-4 font-semibold ${s === size ? "bg-black text-white" : "bg-white"}`}>{s === "a4" ? "A4" : `${s}mm`}</a>)}
          <Button variant="primary" onClick={print}>Print</Button>
        </div>
      )}
      <div ref={box} className="flex flex-col items-center gap-6 print:block" style={{ "--rm": `${margin}mm` } as React.CSSProperties}>{children}</div>
    </div>
  );
}
