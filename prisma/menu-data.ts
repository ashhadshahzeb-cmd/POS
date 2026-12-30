import type { PaymentKind } from "../src/generated/prisma/enums";

/** The Pioneer Broast menu. Prices are in rupees and only used the first time the menu is created. */
export type SeedProduct = { name: string; variants: [name: string, rupees: number][] };
export const MENU: { name: string; color: string; products: SeedProduct[] }[] = [
  { name: "Broast", color: "#f2a600", products: [
    { name: "Full Broast", variants: [["Regular", 2200]] }, { name: "Half Broast", variants: [["Regular", 1100]] }, { name: "Quarter Broast", variants: [["Regular", 550]] },
  ] },
  { name: "Sandwiches", color: "#5b8c3a", products: [{ name: "Chicken Sandwich", variants: [["Regular", 350]] }, { name: "Club Sandwich", variants: [["Regular", 450]] }] },
  { name: "Burgers", color: "#c4231b", products: [{ name: "Zinger Burger", variants: [["Regular", 500]] }, { name: "Chicken Burger", variants: [["Regular", 400]] }, { name: "Beef Burger", variants: [["Regular", 450]] }] },
  { name: "Sides & Extras", color: "#2f7fb5", products: [
    { name: "Chicken Corn Soup", variants: [["Regular", 250]] }, { name: "French Fries", variants: [["Regular", 200]] }, { name: "Coleslaw", variants: [["Regular", 200]] },
    { name: "Cold Drink", variants: [["Small", 100], ["Large", 250]] }, { name: "Bun", variants: [["Regular", 50]] }, { name: "M.W.", variants: [["Small", 60], ["Large", 120]] },
  ] },
];
export const METHODS: { key: string; name: string; kind: PaymentKind }[] = [
  { key: "cash", name: "Cash", kind: "CASH" }, { key: "card", name: "Card", kind: "CARD" }, { key: "bank", name: "Bank transfer", kind: "BANK" },
  { key: "easypaisa", name: "Easypaisa", kind: "WALLET" }, { key: "jazzcash", name: "JazzCash", kind: "WALLET" },
];
export const EXPENSE_CATEGORIES = ["Rent", "Salaries", "Electricity", "Gas", "Ingredients", "Packaging", "Marketing", "Maintenance", "Other"];
export const slugOf = (s: string) => s.toLowerCase().replaceAll("&", "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
