import { randomUUID } from "node:crypto";
import { withDatabase } from "../scripts/env";
import { hashPassword, toActor, type Actor } from "../src/server/auth";
import { db } from "../src/server/db";
import { createItem } from "../src/server/inventory";
import { addItems, placeOrder, setStatus, takePayment } from "../src/server/orders";
import { orderInput } from "../src/server/schemas";
import { setupData } from "./setup-data";

/** Sample data for development. Quantities and costs are made up; replace them with real ones. */
const STOCK: [name: string, unit: string, qty: number, min: number, rupees: number][] = [
  ["Chicken", "kg", 60, 15, 620], ["Beef patty", "piece", 80, 20, 140], ["Burger bun", "piece", 150, 40, 25], ["Bread slice", "piece", 200, 40, 10],
  ["Potatoes", "kg", 50, 10, 110], ["Cooking oil", "litre", 60, 15, 520], ["Broast coating", "kg", 25, 5, 380], ["Cabbage mix", "kg", 15, 4, 160], ["Mayonnaise", "kg", 12, 3, 600],
  ["Cheese slice", "piece", 120, 30, 28], ["Soup base", "kg", 10, 2, 450], ["Small drink bottle", "piece", 96, 24, 65], ["Large drink bottle", "piece", 48, 12, 170],
  ["Small water bottle", "piece", 96, 24, 30], ["Large water bottle", "piece", 60, 12, 65], ["Takeaway box", "piece", 300, 60, 22],
];
const RECIPES: Record<string, Record<string, number>> = {
  "Full Broast": { Chicken: 1.2, "Broast coating": 0.2, "Cooking oil": 0.2, "Takeaway box": 2 }, "Half Broast": { Chicken: 0.6, "Broast coating": 0.1, "Cooking oil": 0.1, "Takeaway box": 1 },
  "Quarter Broast": { Chicken: 0.3, "Broast coating": 0.05, "Cooking oil": 0.05, "Takeaway box": 1 }, "Chicken Sandwich": { "Bread slice": 2, Chicken: 0.1, Mayonnaise: 0.03 },
  "Club Sandwich": { "Bread slice": 3, Chicken: 0.12, Mayonnaise: 0.04, "Cheese slice": 1 }, "Zinger Burger": { "Burger bun": 1, Chicken: 0.18, "Broast coating": 0.04, Mayonnaise: 0.03, "Cooking oil": 0.04 },
  "Chicken Burger": { "Burger bun": 1, Chicken: 0.14, Mayonnaise: 0.03 }, "Beef Burger": { "Burger bun": 1, "Beef patty": 1, Mayonnaise: 0.03 }, "Chicken Corn Soup": { "Soup base": 0.06, Chicken: 0.05 },
  "French Fries": { Potatoes: 0.25, "Cooking oil": 0.04 }, Coleslaw: { "Cabbage mix": 0.15, Mayonnaise: 0.05 }, Bun: { "Burger bun": 1 },
  "Cold Drink/Small": { "Small drink bottle": 1 }, "Cold Drink/Large": { "Large drink bottle": 1 }, "M.W./Small": { "Small water bottle": 1 }, "M.W./Large": { "Large water bottle": 1 },
};

function refuseOutsideDevelopment() {
  const host = new URL(process.env.DATABASE_URL!).hostname;
  if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host))
    throw new Error("Sample data is for development only, so nothing was added. It runs only against a database on this computer and never with NODE_ENV=production.");
}
const actor = async (username: string): Promise<Actor> =>
  toActor(await db.user.findUniqueOrThrow({ where: { username }, include: { role: { include: { permissions: true } } } }));

await withDatabase(async () => {
  refuseOutsideDevelopment();
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 8) throw new Error("Set DEMO_PASSWORD in .env (at least 8 characters). Every sample account will use it.");
  if (await db.inventoryItem.count()) throw new Error("Stock items already exist, so sample data was not added over them.");
  await setupData();

  const passwordHash = await hashPassword(password);
  for (const [username, name, key] of [["demo-owner", "Demo Owner", "SUPER_ADMIN"], ["demo-manager", "Demo Manager", "MANAGER"], ["demo-cashier", "Demo Cashier", "CASHIER"], ["demo-kitchen", "Demo Kitchen", "KITCHEN"]])
    await db.user.upsert({ where: { username }, update: {}, create: { username, name, passwordHash, role: { connect: { key } } } });
  const manager = await actor("demo-manager");
  const stock = new Map<string, string>();
  for (const [name, unit, openingQty, minLevel, rupees] of STOCK)
    stock.set(name, (await createItem(manager, { name, unit, minLevel, openingQty, openingCost: rupees * 100, sku: null, type: "RAW" })).id);
  const variants = await db.productVariant.findMany({ where: { deletedAt: null }, include: { product: true } });
  const find = (key: string) => variants.find((v) => key === v.product.name || key === `${v.product.name}/${v.name}`);
  for (const [key, recipe] of Object.entries(RECIPES)) {
    const v = find(key);
    if (v) await db.recipeItem.createMany({ data: Object.entries(recipe).map(([item, quantity]) => ({ variantId: v.id, inventoryItemId: stock.get(item)!, quantity })) });
  }
  const cheese = await db.addon.create({ data: { name: "Extra cheese", price: 5000, recipe: { create: { inventoryItemId: stock.get("Cheese slice")!, quantity: 1 } } } });
  for (const name of ["Zinger Burger", "Chicken Burger", "Beef Burger"]) { const v = find(name); if (v) await db.productAddon.create({ data: { productId: v.productId, addonId: cheese.id } }); }
  console.log("Sample staff, stock and recipes added. Usernames start with demo- and use DEMO_PASSWORD.");

  if (!process.argv.includes("--orders")) return console.log("For a few sample orders as well, use: npm run db:demo -- --orders (on an empty database)");
  const cashier = await actor("demo-cashier");
  const cash = await db.paymentMethod.findUniqueOrThrow({ where: { key: "cash" } }), card = await db.paymentMethod.findUniqueOrThrow({ where: { key: "card" } });
  const line = (key: string, quantity: number) => ({ variantId: find(key)!.id, quantity });
  const place = async (input: object) => (await placeOrder(cashier, orderInput.parse(input), { idempotencyKey: randomUUID() })).order;
  const pay = (o: { id: string; total: number }, methodId: string) => takePayment(cashier, o.id, [{ methodId, amount: o.total, tendered: null, reference: null }], randomUUID());
  for (const [items, method] of [[[line("Full Broast", 1), line("Cold Drink/Large", 1)], cash], [[line("Zinger Burger", 2), line("French Fries", 2)], card], [[line("Club Sandwich", 1), line("Cold Drink/Small", 1)], cash]] as const) {
    const o = await place({ type: "TAKEAWAY", items });
    await pay(o, method.id);
    await setStatus(manager, o.id, "READY");
    await setStatus(cashier, o.id, "COMPLETED");
  }
  const table = await db.diningTable.findFirstOrThrow({ orderBy: { sortOrder: "asc" } });
  const dine = await place({ type: "DINE_IN", tableId: table.id, items: [line("Half Broast", 2)] });
  await setStatus(manager, dine.id, "PREPARING");
  await addItems(cashier, dine.id, orderInput.shape.items.parse([line("Coleslaw", 1)]), randomUUID());
  console.log("Sample orders added: three completed, one on a table.");
});
