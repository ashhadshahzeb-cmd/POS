"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle, X } from "lucide-react";
import { Dialog as D, Switch as S } from "radix-ui";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/format";
import { toMajor, toMinor } from "@/lib/money";

const button = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-semibold transition-colors select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-crust text-on-crust hover:bg-crust-press",
        dark: "bg-ink text-bg hover:opacity-90",
        outline: "border border-line bg-surface text-ink hover:bg-raised",
        ghost: "text-ink hover:bg-raised",
        danger: "border border-chilli/40 bg-surface text-chilli hover:bg-chilli-soft",
      },
      size: { sm: "h-9 px-3 text-sm", md: "h-11 px-4 text-[15px]", lg: "h-14 px-5 text-lg", icon: "size-11", iconSm: "size-9" },
    },
    defaultVariants: { variant: "outline", size: "md" },
  },
);
export function Button({ className, variant, size, busy, children, disabled, type = "button", ...p }: ComponentProps<"button"> & VariantProps<typeof button> & { busy?: boolean }) {
  return (
    <button type={type} className={cn(button({ variant, size }), className)} disabled={disabled || busy} aria-busy={busy} {...p}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

const control = "w-full rounded-lg border border-line bg-surface px-3 text-ink placeholder:text-ink-2/70 focus:border-ink-2 disabled:opacity-60";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(control, "h-11", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea rows={2} className={cn(control, "py-2.5", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn(control, "h-11 pr-8", className)} {...p} />;

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-sm text-ink-2">{hint}</span>}
      {error && <span className="mt-1 block text-sm text-chilli" role="alert">{error}</span>}
    </label>
  );
}

/** Edits rupees on screen and reports paisa. Empty reports null. */
export function MoneyInput({ value, onChange, prefix = "Rs.", className, ...p }: Omit<ComponentProps<"input">, "value" | "onChange" | "prefix"> & { value: number | null; onChange: (minor: number | null) => void; prefix?: string }) {
  const [text, setText] = useState(value === null ? "" : String(toMajor(value)));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    const typed = text.trim() === "" ? null : toMinor(Number(text));
    if (typed !== value) setText(value === null ? "" : String(toMajor(value)));
  }
  return (
    <span className="relative block">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-2">{prefix}</span>
      <Input
        inputMode="decimal" autoComplete="off" className={cn("num pl-11", className)} value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/,/g, "");
          if (!/^\d*\.?\d{0,2}$/.test(t)) return;
          setText(t);
          const v = t.trim() === "" || t === "." ? null : toMinor(Number(t));
          setSeen(v);
          onChange(v);
        }}
        {...p}
      />
    </span>
  );
}

/** Free decimal entry for stock quantities and recipe amounts. */
export function NumberInput({ value, onChange, className, ...p }: Omit<ComponentProps<"input">, "value" | "onChange"> & { value: number | null; onChange: (n: number | null) => void }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) { setSeen(value); if ((text === "" ? null : Number(text)) !== value) setText(value === null ? "" : String(value)); }
  return (
    <Input inputMode="decimal" autoComplete="off" className={cn("num", className)} value={text}
      onChange={(e) => {
        const t = e.target.value;
        if (!/^\d*\.?\d{0,4}$/.test(t)) return;
        setText(t);
        const v = t === "" || t === "." ? null : Number(t);
        setSeen(v);
        onChange(v);
      }} {...p} />
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <label htmlFor={id} className="min-w-0"><span className="block font-medium">{label}</span>{hint && <span className="block text-sm text-ink-2">{hint}</span>}</label>
      <S.Root id={id} checked={checked} onCheckedChange={onChange} disabled={disabled}
        className="relative h-7 w-12 shrink-0 rounded-full bg-ink-2/40 transition-colors data-[state=checked]:bg-leaf disabled:opacity-50">
        <S.Thumb className="block size-5 translate-x-1 rounded-full bg-white transition-transform data-[state=checked]:translate-x-6" />
      </S.Root>
    </div>
  );
}

export function Dialog({ open, onClose, title, description, children, footer, size = "md" }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; children?: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl";
}) {
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/55" />
        <D.Content aria-describedby={description ? undefined : ""}
          className={cn("fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col rounded-t-2xl bg-surface shadow-2xl outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[90dvh] sm:w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl",
            { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl", xl: "sm:max-w-5xl" }[size])}>
          <div className="flex items-start gap-3 border-b px-5 py-4">
            <div className="min-w-0 flex-1">
              <D.Title className="text-lg font-bold">{title}</D.Title>
              {description && <D.Description className="mt-0.5 text-sm text-ink-2">{description}</D.Description>}
            </div>
            <D.Close asChild><Button variant="ghost" size="iconSm" aria-label="Close"><X className="size-5" /></Button></D.Close>
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-4">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Tabs<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div role="tablist" className={cn("scroll-thin flex gap-1 overflow-x-auto rounded-xl border bg-raised p-1", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cn("h-10 flex-1 rounded-lg px-3.5 text-sm font-semibold whitespace-nowrap text-ink-2 transition-colors", value === o.value && "bg-ink text-bg")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const Card = ({ className, ...p }: ComponentProps<"section">) => <section className={cn("rounded-xl border bg-surface", className)} {...p} />;

export function Tag({ tone = "plain", children, className }: { tone?: "plain" | "amber" | "sky" | "plum" | "leaf" | "chilli"; children: ReactNode; className?: string }) {
  const tones = { plain: "bg-raised text-ink-2 border border-line", amber: "bg-amber-soft text-amber", sky: "bg-sky-soft text-sky", plum: "bg-plum-soft text-plum", leaf: "bg-leaf-soft text-leaf", chilli: "bg-chilli-soft text-chilli" };
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[13px] font-semibold whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="px-6 py-12 text-center"><p className="font-semibold">{title}</p>{children && <div className="mx-auto mt-1 max-w-prose text-ink-2">{children}</div>}</div>;
}
export const Loading = ({ label = "Loading" }: { label?: string }) => (
  <div className="flex items-center justify-center gap-2 py-14 text-ink-2" role="status"><LoaderCircle className="size-5 animate-spin" aria-hidden />{label}…</div>
);

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h1 className="wide text-2xl font-extrabold">{title}</h1><div className="flex flex-wrap items-center gap-2">{children}</div></div>;
}

export type Col<T> = { head: string; cell: (row: T) => ReactNode; right?: boolean; className?: string };
export function DataTable<T>({ rows, cols, id, onRow, empty = "Nothing here yet" }: { rows: T[]; cols: Col<T>[]; id: (r: T) => string; onRow?: (r: T) => void; empty?: string }) {
  if (!rows.length) return <Empty title={empty} />;
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full text-[15px]">
        <thead><tr className="border-b text-left text-sm text-ink-2">{cols.map((c) => <th key={c.head} className={cn("px-4 py-2.5 font-medium whitespace-nowrap", c.right && "text-right")}>{c.head}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={id(r)} onClick={onRow && (() => onRow(r))} onKeyDown={onRow && ((e) => e.key === "Enter" && e.target === e.currentTarget && onRow(r))} tabIndex={onRow ? 0 : undefined}
              className={cn("border-b last:border-0", onRow && "cursor-pointer hover:bg-raised")}>
              {cols.map((c) => <td key={c.head} className={cn("px-4 py-3 align-middle", c.right && "num text-right whitespace-nowrap", c.className)}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
