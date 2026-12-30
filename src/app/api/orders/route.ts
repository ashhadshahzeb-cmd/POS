import { z } from "zod";
import { listOrders, placeOrder } from "@/server/orders";
import { route } from "@/server/http";
import { isoDate, orderType, placeInput } from "@/server/schemas";

const blank = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" ? undefined : v), t.optional());
const filters = z.object({
  q: blank(z.string().max(80)), from: blank(isoDate), to: blank(isoDate), type: blank(orderType),
  status: blank(z.enum(["OPEN", "PENDING", "ACCEPTED", "PREPARING", "READY", "COMPLETED", "CANCELLED"])),
  payment: blank(z.enum(["UNPAID", "PARTIAL", "PAID", "PARTIALLY_REFUNDED", "REFUNDED"])),
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(30),
});
export const GET = route({ perm: ["orders.view", "orders.view_all"], query: filters }, ({ user, query }) => listOrders(user, query));

export const POST = route({ perm: "pos.use", body: placeInput }, async ({ user, body }) => {
  const { idempotencyKey, draftId, payments, ...input } = body;
  const { order, duplicate } = await placeOrder(user, input, { idempotencyKey, draftId, payments });
  return { id: order.id, orderNumber: order.orderNumber, total: order.total, paidTotal: order.paidTotal, duplicate };
});
