"use client";

import { Ban, Bike, Check, CheckCheck, CircleDashed, CookingPot, Hourglass, Pause, ShoppingBag, ThumbsUp, Utensils } from "lucide-react";
import { Tag } from "@/components/ui";
import { PAY_LABEL, TYPE_LABEL, type OrderStatus, type OrderType } from "@/lib/workflow";
import { useSession } from "./session";

const LOOK = {
  DRAFT: ["plain", CircleDashed], HELD: ["plain", Pause], PENDING: ["amber", Hourglass], ACCEPTED: ["sky", ThumbsUp], PREPARING: ["plum", CookingPot],
  READY: ["leaf", Check], OUT_FOR_DELIVERY: ["sky", Bike], DELIVERED: ["leaf", CheckCheck], COMPLETED: ["plain", CheckCheck], CANCELLED: ["chilli", Ban],
} as const;

export function StatusTag({ status, className }: { status: OrderStatus; className?: string }) {
  const [tone, Icon] = LOOK[status];
  const { labels } = useSession();
  return <Tag tone={tone} className={className}><Icon className="size-3.5" aria-hidden />{labels[status]}</Tag>;
}
export type PayStatus = keyof typeof PAY_LABEL;
const PAY_TONE = { UNPAID: "chilli", PARTIAL: "amber", PAID: "leaf", PARTIALLY_REFUNDED: "plain", REFUNDED: "plain" } as const;
export const PayTag = ({ status }: { status: PayStatus }) => <Tag tone={PAY_TONE[status]}>{PAY_LABEL[status]}</Tag>;

export const TYPE_ICON = { DINE_IN: Utensils, TAKEAWAY: ShoppingBag, DELIVERY: Bike } as const;
export function TypeMark({ type, table }: { type: OrderType; table?: string | null }) {
  const Icon = TYPE_ICON[type];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Icon className="size-4 text-ink-2" aria-hidden />{type === "DINE_IN" && table ? `Table ${table}` : TYPE_LABEL[type]}</span>;
}
