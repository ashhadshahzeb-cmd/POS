import Link from "next/link";

export default function NotFound() {
  return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="text-xl font-bold">Page not found</h1><p className="mt-1 text-ink-2">Check the address, or <Link className="font-semibold underline" href="/">go to the start page</Link>.</p></div></main>;
}
