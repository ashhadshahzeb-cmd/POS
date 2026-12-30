"use client";

import { ExternalLink, Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Dialog, Loading } from "@/components/ui";
import { setSlipViewer, slipUrl, type Slip } from "./print";

/** The slip as it will print, with its own Print button. With `auto` it also prints once by itself. */
export function SlipView({ slip, auto }: { slip: Slip; auto?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  // Fixed on first show, so a later re-render can never reload the slip and print it twice.
  const [src] = useState(() => slipUrl(slip, { auto, embed: true }));
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="space-y-3">
      <div className="relative h-[50vh] min-h-64 overflow-hidden rounded-lg border bg-white">
        <iframe ref={frame} src={src} title="Slip" className="size-full" onLoad={() => setLoaded(true)} />
        {!loaded && <div className="absolute inset-0 grid place-items-center bg-surface"><Loading label="Preparing the slip" /></div>}
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" disabled={!loaded} onClick={() => frame.current?.contentWindow?.postMessage("pb-print", location.origin)}><Printer className="size-4" />Print slip</Button>
        <Button onClick={() => window.open(slipUrl(slip), "_blank")}><ExternalLink className="size-4" />Open in a tab</Button>
      </div>
    </div>
  );
}

/** Sits once in the staff layout, so any screen can show a slip on top of whatever is open. */
export function SlipHost() {
  const [slip, setSlip] = useState<(Slip & { n: number }) | null>(null);
  useEffect(() => { setSlipViewer((s) => setSlip({ ...s, n: Date.now() })); return () => setSlipViewer(null); }, []);
  return <Dialog open={!!slip} onClose={() => setSlip(null)} title={slip?.kinds.join() === "kitchen" ? "Kitchen ticket" : "Slip"}>{slip && <SlipView key={slip.n} slip={slip} />}</Dialog>;
}
