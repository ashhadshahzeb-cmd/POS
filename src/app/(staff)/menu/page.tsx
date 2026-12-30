import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { MenuAdmin } from "./menu";

export const metadata: Metadata = { title: "Menu" };
export default async function MenuAdminPage() { await requirePage("menu.manage", "menu.availability"); return <MenuAdmin />; }
