import { calculateBill, type Discount, type TaxRule } from "./pricing";
import type { OrderType } from "./workflow";

export type MenuVariant = { id: string; name: string; price: number; isAvailable: boolean };
export type MenuAddon = { id: string; name: string; price: number };
export type MenuProduct = {
  id: string; name: string; description: string | null; imageId: string | null; isAvailable: boolean; isCombo: boolean;
  variants: MenuVariant[]; addons: { addon: MenuAddon }[]; comboItems: { quantity: number; variant: { name: string; product: { name: string } } }[];
};
export type MenuCategory = { id: string; name: string; color: string; products: MenuProduct[] };

export type CartLine = {
  key: string; productId: string; variantId: string; name: string; variant: string | null; unitPrice: number; addons: MenuAddon[]; quantity: number; note: string;
};
const lineKey = (variantId: string, addonIds: string[], note: string) => [variantId, ...[...addonIds].sort(), note.trim()].join("|");

/** Adds to a matching line when there is one, so tapping a product twice makes it 2, not two rows. */
export function addLine(lines: CartLine[], p: MenuProduct, v: MenuVariant, opts: { addons?: MenuAddon[]; quantity?: number; note?: string } = {}): CartLine[] {
  const addons = opts.addons ?? [], note = opts.note ?? "", quantity = opts.quantity ?? 1;
  const key = lineKey(v.id, addons.map((a) => a.id), note);
  if (lines.some((l) => l.key === key)) return lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(200, l.quantity + quantity) } : l));
  return [...lines, { key, productId: p.id, variantId: v.id, name: p.name, variant: v.name === "Regular" ? null : v.name, unitPrice: v.price, addons, quantity, note }];
}
export const setQuantity = (lines: CartLine[], key: string, quantity: number) =>
  quantity <= 0 ? lines.filter((l) => l.key !== key) : lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(200, quantity) } : l));
export function setNote(lines: CartLine[], key: string, note: string): CartLine[] {
  const l = lines.find((x) => x.key === key);
  if (!l) return lines;
  const next = lineKey(l.variantId, l.addons.map((a) => a.id), note);
  const twin = lines.find((x) => x.key === next && x.key !== key);
  if (twin) return lines.filter((x) => x.key !== key).map((x) => (x.key === next ? { ...x, quantity: Math.min(200, x.quantity + l.quantity) } : x));
  return lines.map((x) => (x.key === key ? { ...x, note, key: next } : x));
}
export const addonsPrice = (l: CartLine) => l.addons.reduce((s, a) => s + a.price, 0);
export const toItems = (lines: CartLine[]) => lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, addonIds: l.addons.map((a) => a.id), note: l.note.trim() || null }));

export const cartBill = (lines: CartLine[], o: { discount?: Discount; charges?: { amount: number }[]; tax?: TaxRule | null }) =>
  calculateBill({ lines: lines.map((l) => ({ unitPrice: l.unitPrice, addonsPrice: addonsPrice(l), quantity: l.quantity })), ...o });

export type { OrderType };

/** Applies current menu prices to a cart, so a price change while the cart is open shows at once. */
export function reprice(lines: CartLine[], menu: MenuCategory[]): CartLine[] {
  const variants = new Map<string, { price: number; addons: Map<string, number> }>();
  for (const c of menu) for (const p of c.products) {
    const addons = new Map(p.addons.map((a) => [a.addon.id, a.addon.price]));
    for (const v of p.variants) variants.set(v.id, { price: v.price, addons });
  }
  return lines.map((l) => {
    const now = variants.get(l.variantId);
    return now ? { ...l, unitPrice: now.price, addons: l.addons.map((a) => ({ ...a, price: now.addons.get(a.id) ?? a.price })) } : l;
  });
}
