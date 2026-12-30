export type OrderStatus =
  | "DRAFT" | "HELD" | "PENDING" | "ACCEPTED" | "PREPARING" | "READY"
  | "OUT_FOR_DELIVERY" | "DELIVERED" | "COMPLETED" | "CANCELLED";
/** DELIVERY is no longer offered. It stays here so orders taken before it was removed can still be read and closed. */
export type OrderType = "DINE_IN" | "TAKEAWAY" | "DELIVERY";
export const ORDER_TYPES = ["DINE_IN", "TAKEAWAY"] as const satisfies OrderType[];

export const OPEN_STATUSES = ["PENDING", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED"] as const satisfies OrderStatus[];
export const KITCHEN_STATUSES = ["PENDING", "ACCEPTED", "PREPARING", "READY"] as const satisfies OrderStatus[];
/** An order counts as a sale once the food has been handed over. */
export const SOLD_STATUSES = ["DELIVERED", "COMPLETED"] as const satisfies OrderStatus[];

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  DRAFT: ["PENDING", "CANCELLED"],
  HELD: ["PENDING", "CANCELLED"],
  PENDING: ["ACCEPTED", "PREPARING", "READY", "CANCELLED"],
  ACCEPTED: ["PREPARING", "READY", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["PREPARING", "COMPLETED", "CANCELLED"],
  OUT_FOR_DELIVERY: ["COMPLETED", "CANCELLED"],
  DELIVERED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const canMove = (from: OrderStatus, to: OrderStatus) => NEXT[from].includes(to);

/** The one-tap next step on the kitchen screen. */
export const kitchenNext = (s: OrderStatus): OrderStatus | null =>
  s === "PENDING" ? "ACCEPTED" : s === "ACCEPTED" ? "PREPARING" : s === "PREPARING" ? "READY" : null;

export type DeductOn = "PLACED" | "ACCEPTED" | "COMPLETED";
const REACHED: Record<DeductOn, OrderStatus[]> = {
  PLACED: ["PENDING", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "COMPLETED"],
  ACCEPTED: ["ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "COMPLETED"],
  COMPLETED: ["DELIVERED", "COMPLETED"],
};
export const stockShouldBeDeducted = (rule: DeductOn, status: OrderStatus) => REACHED[rule].includes(status);

export const TYPE_LABEL: Record<OrderType, string> = { DINE_IN: "Dine-in", TAKEAWAY: "Takeaway", DELIVERY: "Delivery" };
export const PAY_LABEL = {
  UNPAID: "Unpaid", PARTIAL: "Part paid", PAID: "Paid",
  PARTIALLY_REFUNDED: "Part refunded", REFUNDED: "Refunded",
} as const;
