import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { Activity } from "./activity";

export const metadata: Metadata = { title: "Activity log" };
export default async function ActivityPage() { await requirePage("audit.view"); return <Activity />; }
