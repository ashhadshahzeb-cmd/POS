"use client";

import {
  Boxes, ChefHat, ClipboardList, Contact, KeyRound, LayoutDashboard, LogOut, Menu, Moon, ReceiptText, ScrollText, Settings, ShoppingCart,
  SunMedium, UtensilsCrossed, X, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode, useSyncExternalStore } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/client";
import { cn } from "@/lib/format";
import type { Permission } from "@/lib/permissions";
import { Mark, Wordmark } from "./brand";
import { useSession } from "./session";

const NAV: { group: string; links: [href: string, label: string, icon: LucideIcon, anyOf: Permission[]][] }[] = [
  { group: "Service", links: [
    ["/pos", "POS", ShoppingCart, ["pos.use"]], ["/orders", "Orders", ClipboardList, ["orders.view", "orders.view_all"]], ["/kitchen", "Kitchen", ChefHat, ["kitchen.view"]],
  ] },
  { group: "Manage", links: [
    ["/dashboard", "Dashboard", LayoutDashboard, ["dashboard.view"]], ["/menu", "Menu", UtensilsCrossed, ["menu.manage", "menu.availability"]],
    ["/inventory", "Inventory", Boxes, ["inventory.view"]], ["/expenses", "Expenses", ReceiptText, ["expenses.manage"]], ["/customers", "Customers", Contact, ["customers.view"]],
  ] },
  { group: "System", links: [
    ["/settings", "Settings", Settings, ["settings.manage"]], ["/activity", "Activity log", ScrollText, ["audit.view"]],
  ] },
];

const isDark = () => document.documentElement.classList.contains("dark");
/** The server cannot know the saved theme, so the first render matches it and then follows the page. */
function watchTheme(changed: () => void) {
  const o = new MutationObserver(changed);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => o.disconnect();
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname(), s = useSession();
  const [open, setOpen] = useState(false);
  const dark = useSyncExternalStore(watchTheme, isDark, () => false);
  // Busy screens get a slim rail so the menu and tickets have the room.
  const slim = path.startsWith("/pos") || path.startsWith("/kitchen");
  const groups = NAV.map((g) => ({ ...g, links: g.links.filter(([, , , p]) => p.some((x) => s.can(x))) })).filter((g) => g.links.length);
  const flip = () => {
    const next = document.documentElement.classList.toggle("dark");
    try { localStorage.setItem("pb-theme", next ? "dark" : "light"); } catch { /* private mode */ }
  };
  const signOut = async () => { await api("/api/auth/logout", "POST").catch(() => {}); location.href = "/login"; };

  const nav = (rail: boolean) => (
    <>
      <nav aria-label="Main" className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {groups.map((g) => (
          <div key={g.group} className="mt-3">
            {!rail && <p className="px-3 pb-1 text-xs font-semibold text-chrome-ink-2">{g.group}</p>}
            {g.links.map(([href, label, Icon]) => {
              const on = path === href || path.startsWith(`${href}/`);
              return (
                <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined}
                  className={cn("flex items-center gap-3 rounded-lg px-3 font-medium text-chrome-ink-2 hover:bg-white/8 hover:text-chrome-ink", rail ? "flex-col gap-1 px-1 py-2 text-[11px]" : "h-11 text-[15px]", on && "bg-crust text-on-crust hover:bg-crust hover:text-on-crust")}>
                  <Icon className="size-5" aria-hidden />{label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className={cn("border-t border-white/10 p-2 text-chrome-ink", rail && "flex flex-col items-center")}>
        {!rail && <p className="truncate px-3 pt-1 text-sm font-semibold">{s.name}<span className="block font-normal text-chrome-ink-2">{s.role}</span></p>}
        <div className={cn("flex", rail ? "flex-col" : "mt-1")}>
          <button type="button" onClick={flip} className="grid size-11 place-items-center rounded-lg text-chrome-ink-2 hover:bg-white/8 hover:text-chrome-ink" aria-label={dark ? "Use light theme" : "Use dark theme"} suppressHydrationWarning>{dark ? <SunMedium className="size-5" /> : <Moon className="size-5" />}</button>
          <Link href="/change-password" className="grid size-11 place-items-center rounded-lg text-chrome-ink-2 hover:bg-white/8 hover:text-chrome-ink" aria-label="Change password"><KeyRound className="size-5" /></Link>
          <button type="button" onClick={signOut} className="grid size-11 place-items-center rounded-lg text-chrome-ink-2 hover:bg-white/8 hover:text-chrome-ink" aria-label="Sign out"><LogOut className="size-5" /></button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-dvh flex-col lg:flex-row">
      <aside className={cn("hidden shrink-0 flex-col bg-chrome lg:flex", slim ? "w-[84px]" : "w-[216px]")}>
        <div className={cn("flex h-16 items-center text-chrome-ink", slim ? "justify-center" : "px-4")}>{slim ? <Mark logoId={s.brand.logoId} /> : <Wordmark logoId={s.brand.logoId} name={s.brand.name} />}</div>
        {nav(slim)}
      </aside>
      <header className="flex h-14 shrink-0 items-center justify-between bg-chrome px-3 text-chrome-ink lg:hidden">
        <Wordmark logoId={s.brand.logoId} name={s.brand.name} />
        <Button variant="ghost" size="icon" className="text-chrome-ink hover:bg-white/10" onClick={() => setOpen(true)} aria-label="Open menu"><Menu /></Button>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-black/55" onClick={() => setOpen(false)} aria-label="Close menu" />
          <div className="absolute inset-y-0 right-0 flex w-72 flex-col bg-chrome">
            <div className="flex h-14 items-center justify-end px-3"><Button variant="ghost" size="icon" className="text-chrome-ink hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Close menu"><X /></Button></div>
            {nav(false)}
          </div>
        </div>
      )}
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}
export const Page = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("mx-auto max-w-7xl p-4 sm:p-6", className)}>{children}</div>;
