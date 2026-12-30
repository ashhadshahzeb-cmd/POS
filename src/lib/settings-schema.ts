import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time, for example 11:00");
const day = z.object({ closed: z.boolean(), open: time, close: time });
const prefix = z.string().trim().regex(/^[A-Za-z0-9]{0,6}$/, "Up to 6 letters or digits");
const label = (d: string) => z.string().trim().min(1).max(24).default(d);

export const settingsSchema = {
  restaurant: z.object({
    name: z.string().trim().min(1).max(60).default("Pioneer Broast"),
    tagline: z.string().max(80).default("Broast, burgers and sandwiches"),
    address: z.string().max(200).default(""),
    phone: z.string().max(40).default(""),
    logoId: z.string().nullable().default(null),
    currency: z.string().trim().min(1).max(5).default("Rs."),
    timezone: z.string().default("Asia/Karachi").refine((tz) => {
      try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
    }, "Unknown time zone"),
    dayStartHour: z.number().int().min(0).max(12).default(5),
  }),
  receipt: z.object({
    header: z.string().max(200).default(""),
    footer: z.string().max(300).default("Thank you for choosing Pioneer Broast!"),
    adminFooter: z.string().max(300).default("Internal copy. Not for customers."),
    size: z.enum(["58", "80", "a4"]).default("80"),
    showLogo: z.boolean().default(true),
    autoPrint: z.enum(["none", "customer", "both"]).default("none"),
    autoPrintKitchen: z.boolean().default(false),
    marginMm: z.number().min(0).max(10).default(3),
    fontScale: z.number().min(0.8).max(1.4).default(1),
  }),
  tax: z.object({
    enabled: z.boolean().default(false),
    name: z.string().trim().min(1).max(20).default("GST"),
    rateBps: z.number().int().min(0).max(10_000).default(0),
    inclusive: z.boolean().default(false),
    registration: z.string().max(40).default(""),
  }),
  discount: z.object({
    maxBps: z.number().int().min(0).max(10_000).default(1000),
    requireReason: z.boolean().default(true),
  }),
  numbering: z.object({
    orderPrefix: prefix.default("PB"),
    receiptPrefix: prefix.default("R"),
    dailyReset: z.boolean().default(true),
  }),
  hours: z.object({
    days: z.array(day).length(7).default(Array.from({ length: 7 }, () => ({ closed: false, open: "11:00", close: "02:00" }))),
  }),
  online: z.object({
    enabled: z.boolean().default(true),
    dineIn: z.boolean().default(true),
    takeaway: z.boolean().default(true),
    prepMinutes: z.number().int().min(1).max(300).default(30),
    closedMessage: z.string().max(200).default("We are not taking online orders right now."),
  }),
  kitchen: z.object({
    delayMinutes: z.number().int().min(1).max(240).default(20),
    sound: z.boolean().default(true),
    autoAcceptPos: z.boolean().default(false),
  }),
  statuses: z.object({
    DRAFT: label("Draft"), HELD: label("On hold"), PENDING: label("Pending"), ACCEPTED: label("Accepted"),
    PREPARING: label("Preparing"), READY: label("Ready"), OUT_FOR_DELIVERY: label("Out for delivery"),
    DELIVERED: label("Delivered"), COMPLETED: label("Completed"), CANCELLED: label("Cancelled"),
  }),
  inventory: z.object({ deductOn: z.enum(["PLACED", "ACCEPTED", "COMPLETED"]).default("COMPLETED") }),
};

export type SettingKey = keyof typeof settingsSchema;
export type Settings = { [K in SettingKey]: z.output<(typeof settingsSchema)[K]> };
export const SETTING_KEYS = Object.keys(settingsSchema) as SettingKey[];
export const isSettingKey = (k: string): k is SettingKey => k in settingsSchema;
export const defaultSettings = () =>
  Object.fromEntries(SETTING_KEYS.map((k) => [k, settingsSchema[k].parse({})])) as Settings;
