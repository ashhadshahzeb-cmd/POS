import { Wordmark } from "@/components/brand";

export default function NoAccess() {
  return (
    <main className="grid min-h-dvh place-items-center bg-chrome p-4 text-center text-chrome-ink">
      <div><Wordmark className="mb-6 justify-center" /><h1 className="text-xl font-bold">Nothing to show yet</h1><p className="mt-1 text-chrome-ink-2">Your role has no screens switched on. Ask an administrator to update it.</p></div>
    </main>
  );
}
