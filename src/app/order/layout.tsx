import type { Metadata } from "next";

export const metadata: Metadata = { title: "Order online", description: "Order broast, burgers and sandwiches from Pioneer Broast for dine-in or takeaway." };
export default function OrderLayout({ children }: { children: React.ReactNode }) { return <div className="min-h-dvh bg-bg">{children}</div>; }
