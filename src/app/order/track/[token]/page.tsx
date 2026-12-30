import type { Metadata } from "next";
import { Tracker } from "./tracker";

export const metadata: Metadata = { title: "Your order", robots: { index: false }, referrer: "no-referrer" };
export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) { return <Tracker token={(await params).token} />; }
