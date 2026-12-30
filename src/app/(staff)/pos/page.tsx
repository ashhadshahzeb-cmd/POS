import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePage } from "@/server/page-auth";
import { Pos } from "./pos";

export const metadata: Metadata = { title: "POS" };
export default async function PosPage() { await requirePage("pos.use"); return <Suspense><Pos /></Suspense>; }
