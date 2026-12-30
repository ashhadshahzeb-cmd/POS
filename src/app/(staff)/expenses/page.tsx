import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { Expenses } from "./expenses";

export const metadata: Metadata = { title: "Expenses" };
export default async function ExpensesPage() { await requirePage("expenses.manage"); return <Expenses />; }
