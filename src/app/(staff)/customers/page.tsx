import type { Metadata } from "next";
import { requirePage } from "@/server/page-auth";
import { Customers } from "./customers";

export const metadata: Metadata = { title: "Customers" };
export default async function CustomersPage() { await requirePage("customers.view"); return <Customers />; }
