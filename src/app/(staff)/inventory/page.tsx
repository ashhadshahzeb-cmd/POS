import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { Inventory } from "./inventory";

export const metadata: Metadata = { title: "Inventory" };
export default async function InventoryPage() { await requirePage("inventory.view"); return <Inventory />; }
