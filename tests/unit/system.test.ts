import { describe, expect, it } from "vitest";
import { defaultSettings, settingsSchema } from "@/lib/settings-schema";
import { formatOrderNumber } from "@/server/numbering";
import { orderInput, orderPatch, placeInput } from "@/server/schemas";
import { MENU } from "../../prisma/menu-data";
import { expired, parentsFirst } from "../../scripts/backup-lib.mjs";

it("seeds exactly the Pioneer Broast menu", () => {
  const prices = MENU.flatMap((c) => c.products.map((p) => `${c.name}: ${p.name} ${p.variants.map((v) => v[1]).join("/")}`));
  expect(prices).toEqual(["Broast: Full Broast 2200", "Broast: Half Broast 1100", "Broast: Quarter Broast 550", "Sandwiches: Chicken Sandwich 350", "Sandwiches: Club Sandwich 450", "Burgers: Zinger Burger 500", "Burgers: Chicken Burger 400", "Burgers: Beef Burger 450",
    "Sides & Extras: Chicken Corn Soup 250", "Sides & Extras: French Fries 200", "Sides & Extras: Coleslaw 200", "Sides & Extras: Cold Drink 100/250", "Sides & Extras: Bun 50", "Sides & Extras: M.W. 60/120"]);
});
it("formats order numbers", () => { expect(formatOrderNumber("PB", true, "2026-12-29", 7)).toBe("PB-261229-007"); expect(formatOrderNumber("PB", false, "2026-12-29", 7)).toBe("PB-000007"); expect(formatOrderNumber("", false, "2026-12-29", 1234567)).toBe("1234567"); });

describe("settings", () => {
  it("have valid defaults", () => { const s = defaultSettings(); expect(s.restaurant.name).toBe("Pioneer Broast"); expect(s.tax.enabled).toBe(false); expect(s.hours.days).toHaveLength(7); });
  it("reject nonsense", () => { expect(settingsSchema.restaurant.safeParse({ timezone: "Mars/Base" }).success).toBe(false); expect(settingsSchema.tax.safeParse({ rateBps: 20_000 }).success).toBe(false); });
});
describe("incoming orders", () => {
  const items = [{ variantId: "v1", quantity: 1 }];
  it("drop any price the browser sends", () => { const o = orderInput.parse({ type: "TAKEAWAY", items: [{ ...items[0], unitPrice: 1, price: 1 }], total: 1 }); expect(o.items[0]).toEqual({ variantId: "v1", quantity: 1, addonIds: [], note: null }); expect(o).not.toHaveProperty("total"); });
  it("reject bad quantities, amounts and percentages", () => {
    for (const quantity of [0, -1, 1.5, 201]) expect(orderInput.safeParse({ type: "TAKEAWAY", items: [{ variantId: "v1", quantity }] }).success).toBe(false);
    expect(orderInput.safeParse({ type: "TAKEAWAY", items, discount: { type: "PERCENT", value: 10_001 } }).success).toBe(false);
    expect(placeInput.safeParse({ type: "TAKEAWAY", items, idempotencyKey: "12345678", payments: [{ methodId: "m", amount: -5 }] }).success).toBe(false);
    expect(placeInput.safeParse({ type: "TAKEAWAY", items }).success).toBe(false);
  });
  it("leave unsent fields alone when editing", () => { expect(orderPatch.parse({ notes: "" })).toEqual({ notes: null }); expect(orderPatch.parse({})).toEqual({}); });
});
describe("backups", () => {
  it("load parents before children, and refuse circles", () => {
    const tables = ["Payment", "Order", "User"].map((name) => ({ name, columns: [] }));
    expect(parentsFirst(tables, [{ child: "Payment", parent: "Order" }, { child: "Order", parent: "User" }]).map((x: { name: string }) => x.name)).toEqual(["User", "Order", "Payment"]);
    expect(() => parentsFirst(tables, [{ child: "User", parent: "Order" }, { child: "Order", parent: "User" }])).toThrow(/circle/);
  });
  it("expire by age but always keep the newest and never touch other folders", () => {
    const now = Date.parse("2026-12-29T00:00:00Z"), a = "pioneer-2026-10-01T00-00-00Z", b = "pioneer-2026-12-28T00-00-00Z";
    expect(expired([a, b, "photos", `${a}.partial`], now, 30)).toEqual([a]); expect(expired([a], now, 30)).toEqual([]); expect(expired([a, b], now, 0)).toEqual([]);
  });
});
