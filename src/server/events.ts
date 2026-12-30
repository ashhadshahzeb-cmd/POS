import { Client } from "pg";
import { CHANNEL, type LiveEvent } from "./audit";

/** LISTEN does not work through a connection pooler, so hosts that pool also give a direct address. */
const directUrl = () => process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

type Listener = (e: LiveEvent) => void;
type Hub = { listeners: Set<Listener>; client?: Client; retry?: NodeJS.Timeout };
const g = globalThis as unknown as { __hub?: Hub };
const hub = (g.__hub ??= { listeners: new Set() });

/**
 * One PostgreSQL LISTEN connection per server process feeds every screen. Because the database
 * does the fan-out, this also works when several copies of the app run side by side.
 */
async function connect() {
  if (hub.client || !directUrl()) return;
  const client = new Client({ connectionString: directUrl(), keepAlive: true });
  hub.client = client;
  const lost = () => {
    if (hub.client !== client) return;
    hub.client = undefined;
    client.removeAllListeners();
    client.on("error", () => {});
    client.end().catch(() => {});
    clearTimeout(hub.retry);
    if (hub.listeners.size) hub.retry = setTimeout(() => void connect(), 2000);
  };
  client.on("error", lost);
  client.on("end", lost);
  client.on("notification", (m) => {
    if (!m.payload) return;
    const e = JSON.parse(m.payload) as LiveEvent;
    for (const l of hub.listeners) l(e);
  });
  try {
    await client.connect();
    await client.query(`LISTEN ${CHANNEL}`);
  } catch { lost(); }
}

export function subscribe(l: Listener) {
  hub.listeners.add(l);
  void connect();
  return () => { hub.listeners.delete(l); };
}
