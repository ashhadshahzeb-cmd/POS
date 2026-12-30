"use client";

import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="grid min-h-[60dvh] place-items-center p-6 text-center"><div><h1 className="text-xl font-bold">This screen could not load</h1><p className="mt-1 mb-4 text-ink-2">Nothing was lost. If it keeps happening, check that the server and database are running.</p><Button variant="primary" onClick={reset}>Try again</Button></div></div>;
}
