import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { SettingsScreen } from "./settings";

export const metadata: Metadata = { title: "Settings" };
export default async function SettingsScreenPage() { await requirePage("settings.manage"); return <SettingsScreen />; }
