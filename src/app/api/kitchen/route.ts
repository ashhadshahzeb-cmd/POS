import { z } from "zod";
import { kitchenOrders } from "@/server/orders";
import { route } from "@/server/http";
import { getSettings } from "@/server/settings";

export const GET = route({ perm: "kitchen.view", query: z.object({ view: z.enum(["active", "done"]).default("active") }) }, async ({ query }) => {
  const [orders, s] = await Promise.all([kitchenOrders(query.view), getSettings()]);
  return { orders, now: new Date(), delayMinutes: s.kitchen.delayMinutes, sound: s.kitchen.sound, labels: s.statuses };
});
