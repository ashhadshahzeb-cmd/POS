import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { Dashboard } from "./dashboard";

export const metadata: Metadata = { title: "Dashboard" };
export default async function DashboardPage() { await requirePage("dashboard.view"); return <Dashboard />; }
