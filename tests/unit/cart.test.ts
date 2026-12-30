import { describe, expect, it } from "vitest";
import { addLine, cartBill, reprice, setNote, setQuantity, toItems, type MenuProduct } from "@/lib/cart";

const v = { id: "v1", name: "Regular", price: 50_000, isAvailable: true }, cheese = { id: "a1", name: "Cheese", price: 5_000 };
const zinger: MenuProduct = { id: "p1", name: "Zinger Burger", description: null, imageId: null, isAvailable: true, isCombo: false, variants: [v], addons: [{ addon: cheese }], comboItems: [] };
describe("cart", () => {
  it("joins repeats and keeps different choices apart", () => {
    let c = addLine([], zinger, v); c = addLine(c, zinger, v); c = addLine(c, zinger, v, { addons: [cheese] }); c = addLine(c, zinger, v, { note: "no mayo" });
    expect(c.map((l) => l.quantity)).toEqual([2, 1, 1]);
    expect(cartBill(c, {}).total).toBe(4 * 50_000 + 5_000);
  });
  it("removes a line at zero and caps the quantity", () => { const c = addLine([], zinger, v); expect(setQuantity(c, c[0].key, 0)).toEqual([]); expect(setQuantity(c, c[0].key, 999)[0].quantity).toBe(200); });
  it("merges lines when a note makes them the same", () => { const c = addLine(addLine([], zinger, v), zinger, v, { note: "no mayo" }); expect(setNote(c, c[0].key, "no mayo").map((l) => l.quantity)).toEqual([2]); });
  it("sends no prices to the server", () => expect(Object.keys(toItems(addLine([], zinger, v))[0]).sort()).toEqual(["addonIds", "note", "quantity", "variantId"]));
  it("follows menu price changes", () => {
    const c = addLine([], zinger, v, { addons: [cheese] });
    const now = { ...zinger, variants: [{ ...v, price: 60_000 }], addons: [{ addon: { ...cheese, price: 7_000 } }] };
    expect(cartBill(reprice(c, [{ id: "c", name: "Burgers", color: "#000000", products: [now] }]), {}).total).toBe(67_000);
  });
});
