import { publicRoute, rateLimit } from "@/server/http";
import { placeOnline } from "@/server/online";
import { key, orderInput } from "@/server/schemas";

const body = orderInput.pick({ type: true, tableId: true, customerName: true, customerPhone: true, notes: true, items: true }).extend({ idempotencyKey: key });
export const POST = publicRoute({ body }, ({ body: { idempotencyKey, ...input }, ip }) => {
  rateLimit(`order:${ip}`, ip === "direct" ? 60 : 8, 10 * 60_000);
  if (input.customerPhone) rateLimit(`order-phone:${input.customerPhone.replace(/\D/g, "")}`, 5, 30 * 60_000);
  return placeOnline(input, idempotencyKey);
});
