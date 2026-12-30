import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { Kitchen } from "./kitchen";

export const metadata: Metadata = { title: "Kitchen" };
export default async function KitchenPage() { await requirePage("kitchen.view"); return <Kitchen />; }
