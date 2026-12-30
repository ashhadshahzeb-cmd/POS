import { orderDetail, updateOrder } from "@/server/orders";
import { route } from "@/server/http";
import { orderPatch } from "@/server/schemas";

export const GET = route({ perm: ["orders.view", "orders.view_all"] }, ({ user, params }) => orderDetail(user, params.id));
export const PATCH = route({ perm: "orders.edit", body: orderPatch }, async ({ user, params, body }) => { await updateOrder(user, params.id, body); });
