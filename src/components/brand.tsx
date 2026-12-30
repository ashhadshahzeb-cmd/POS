import { Drumstick } from "lucide-react";
import { cn } from "@/lib/format";

/** Shows the uploaded logo when there is one, otherwise the drawn mark. */
export function Mark({ logoId, className }: { logoId?: string | null; className?: string }) {
  if (logoId)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/media/${logoId}`} alt="" className={cn("size-10 rounded-lg object-contain", className)} />;
  return <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg bg-[#c4231b] text-white", className)}><Drumstick className="size-[62%]" strokeWidth={2.2} aria-hidden /></span>;
}
export function Wordmark({ className, logoId, name = "Pioneer Broast" }: { className?: string; logoId?: string | null; name?: string }) {
  const [first, ...rest] = name.split(" ");
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Mark logoId={logoId} />
      <span className="wide leading-none font-black uppercase"><span className="block text-[17px]">{first}</span>{rest.length > 0 && <span className="mt-0.5 block text-[13px] tracking-[0.13em] text-crust">{rest.join(" ")}</span>}</span>
    </span>
  );
}
