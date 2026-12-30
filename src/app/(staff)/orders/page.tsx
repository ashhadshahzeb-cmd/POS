import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { Orders } from "./orders";

export const metadata: Metadata = { title: "Orders" };
export default async function OrdersPage() { await requirePage("orders.view", "orders.view_all"); return <Orders />; }
