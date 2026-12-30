"use client";

import { toast } from "sonner";

export type PrintKind = "customer" | "admin" | "kitchen";
export type Slip = { orderId: string; kinds: PrintKind[]; addedOnly?: boolean };

export const slipUrl = (s: Slip, o: { auto?: boolean; embed?: boolean } = {}) =>
  `/print/${s.orderId}?kinds=${s.kinds.join(",")}${s.addedOnly ? "&added=1" : ""}${o.auto ? "&auto=1" : ""}${o.embed ? "&embed=1" : ""}`;

let show: ((s: Slip) => void) | null = null;
export const setSlipViewer = (f: typeof show) => { show = f; };
/** Shows the slip on screen, ready to print. */
export const showSlip = (orderId: string, kinds: PrintKind[]) => { if (show) show({ orderId, kinds }); else window.open(slipUrl({ orderId, kinds }), "_blank"); };

/** Prints without showing anything, for slips that Settings says to print automatically. */
export function printReceipts(orderId: string, kinds: PrintKind[], opts: { addedOnly?: boolean } = {}) {
  document.getElementById("pb-print")?.remove();
  const f = document.createElement("iframe");
  f.id = "pb-print";
  f.title = "Receipt print frame";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:900px;height:1px;border:0;opacity:0;pointer-events:none";
  f.src = slipUrl({ orderId, kinds, ...opts }, { auto: true });
  f.onerror = () => toast.error("The receipt could not be opened.");
  document.body.append(f);
}
