import { z } from "zod";
import { ORDER_TYPES } from "@/lib/workflow";

export const id = z.string().min(1).max(40);
export const key = z.string().min(8).max(80);
export const paisa = z.number().int().min(0).max(1_000_000_000);
export const positivePaisa = paisa.min(1, "Enter an amount");
export const text = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
export const reason = z.string().trim().min(3, "Give a reason (at least 3 characters)").max(200);
export const phone = z.string().trim().regex(/^\+?[0-9][0-9\s-]{6,18}$/, "Enter a valid phone number");
export const optionalPhone = z.union([phone, z.literal(""), z.null()]).optional().transform((v) => v || null);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date").refine((d) => !Number.isNaN(Date.parse(d)), "Choose a valid date");
export const orderType = z.enum(ORDER_TYPES);

export const orderItemInput = z.object({
  variantId: id,
  quantity: z.number().int().min(1).max(200),
  addonIds: z.array(id).max(20).default([]),
  note: text(140),
});
export const discountInput = z.object({
  type: z.enum(["PERCENT", "FIXED"]), value: paisa, reason: text(140),
}).refine((d) => d.type === "FIXED" || d.value <= 10_000, "A percentage cannot be over 100");
export const chargeInput = z.object({ label: z.string().trim().min(1).max(40), amount: positivePaisa });
export const paymentInput = z.object({
  methodId: id, amount: positivePaisa, tendered: paisa.nullish(), reference: text(60),
});

export const orderInput = z.object({
  type: orderType,
  tableId: id.nullish(),
  customerName: text(80),
  customerPhone: optionalPhone,
  notes: text(300),
  internalNotes: text(300),
  isPriority: z.boolean().default(false),
  items: z.array(orderItemInput).max(100),
  discount: discountInput.nullish(),
  charges: z.array(chargeInput).max(10).default([]),
});
export type OrderInput = z.output<typeof orderInput>;
export type PaymentInput = z.output<typeof paymentInput>;

export const placeInput = orderInput.extend({
  idempotencyKey: key,
  draftId: id.nullish(),
  payments: z.array(paymentInput).max(6).default([]),
});
export const draftInput = orderInput.extend({
  draftId: id.nullish(), status: z.enum(["DRAFT", "HELD"]), heldLabel: text(40),
});
/** Patch fields stay undefined when not sent, so a partial edit never blanks the others. */
const patchText = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null).optional();
export const orderPatch = z.object({
  tableId: id.optional(),
  customerName: patchText(80),
  customerPhone: z.union([phone, z.literal(""), z.null()]).transform((v) => v || null).optional(),
  notes: patchText(300), internalNotes: patchText(300),
  isPriority: z.boolean().optional(),
  discount: discountInput.nullable().optional(),
  charges: z.array(chargeInput).max(10).optional(),
});
export type OrderPatch = z.output<typeof orderPatch>;
