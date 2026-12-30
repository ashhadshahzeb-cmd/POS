import { can } from "@/server/auth";
import { subscribe } from "@/server/events";
import { route } from "@/server/http";

export const dynamic = "force-dynamic";
/** The longest one connection may stay open on Vercel. The stream closes itself just before that, and the screen reconnects. */
export const maxDuration = 300;

/** Live updates for signed-in screens. Events say what changed, never the data itself. */
export const GET = route({}, async ({ user, req }) => {
  const enc = new TextEncoder();
  const seesOrders = can(user, "orders.view") || can(user, "pos.use") || can(user, "kitchen.view") || can(user, "dashboard.view");
  let stop = () => {};
  const stream = new ReadableStream({
    start(c) {
      const send = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { stop(); } };
      const off = subscribe((e) => {
        if (e.t === "order" && !seesOrders) return;
        send(`data: ${JSON.stringify(e.t === "order" ? { t: e.t, id: e.id, status: e.status, isNew: e.isNew } : e)}\n\n`);
      });
      const beat = setInterval(() => send(": keep-alive\n\n"), 20_000);
      // Reconnecting re-checks the session, so a signed-out screen stops receiving within minutes.
      const end = setTimeout(() => stop(), 285_000);
      stop = () => { stop = () => {}; off(); clearInterval(beat); clearTimeout(end); try { c.close(); } catch { /* already closed */ } };
      req.signal.addEventListener("abort", () => stop());
      send("retry: 2000\n\n");
    },
    cancel() { stop(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
});
