"use client";

import { ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { cleanRecipe, RecipeEditor, type Ingredient, type RecipeRow } from "@/components/recipe-editor";
import { useSession } from "@/components/session";
import { Page } from "@/components/shell";
import { Button, Card, DataTable, Dialog, Empty, Field, Input, Loading, MoneyInput, NumberInput, PageHead, Select, Tabs, Tag, Textarea, Toggle } from "@/components/ui";
import { api, refresh, upload, useAction, useApi } from "@/lib/client";

type Variant = { id: string; name: string; price: number; cost: number | null; unitCost: number | null; isAvailable: boolean; recipe: { inventoryItemId: string; quantity: number }[] };
type Product = { id: string; name: string; description: string | null; categoryId: string; imageId: string | null; isAvailable: boolean; isHidden: boolean; showOnline: boolean; isCombo: boolean; sortOrder: number; variants: Variant[]; addonIds: string[]; comboItems: { variantId: string; quantity: number }[] };
type Category = { id: string; name: string; color: string; sortOrder: number; isActive: boolean };
type Addon = { id: string; name: string; price: number; cost: number | null; isActive: boolean; recipe: { inventoryItemId: string; quantity: number }[] };
type Data = { categories: Category[]; products: Product[]; addons: Addon[]; ingredients: Ingredient[] };
const reload = () => refresh("/api/menu", "/api/pos");

export function MenuAdmin() {
  const { can, money } = useSession(), manage = can("menu.manage"), cost = can("costs.view");
  const { data: d, error } = useApi<Data>("/api/menu");
  const [tab, setTab] = useState<"items" | "categories" | "extras">("items"), [cat, setCat] = useState(""), [q, setQ] = useState("");
  const [edit, setEdit] = useState<{ product?: Product; category?: Category; addon?: Addon; kind: "product" | "category" | "addon" } | null>(null);
  const { busy, run } = useAction();
  if (error) return <Empty title="The menu could not load">{error.message}</Empty>;
  if (!d) return <Loading />;
  const rows = d.products.filter((p) => (!cat || p.categoryId === cat) && p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const remove = (path: string, what: string) => { if (confirm(`Remove ${what}? Past orders keep their record of it.`)) void run(async () => { await api(path, "DELETE"); await reload(); }, "Removed"); };
  const add = { items: ["product", "Add item"], categories: ["category", "Add category"], extras: ["addon", "Add extra"] } as const;
  return (
    <Page>
      <PageHead title="Menu">{manage && <Button variant="primary" onClick={() => setEdit({ kind: add[tab][0] })}><Plus className="size-4" />{add[tab][1]}</Button>}</PageHead>
      {manage && <Tabs className="mb-4 max-w-md" value={tab} onChange={setTab} options={[{ value: "items", label: "Items" }, { value: "categories", label: "Categories" }, { value: "extras", label: "Extras" }]} />}
      {tab === "items" && (
        <>
          <div className="mb-3 flex gap-2"><Input className="max-w-xs" placeholder="Search items" aria-label="Search items" value={q} onChange={(e) => setQ(e.target.value)} /><Select className="max-w-56" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
          <Card><DataTable rows={rows} id={(p) => p.id} empty="No items here" cols={[
            { head: "Item", cell: (p) => <span className="font-semibold">{p.name}{p.isCombo && <Tag className="ml-2">Combo</Tag>}{p.isHidden && <Tag className="ml-2">Hidden</Tag>}{!p.showOnline && !p.isHidden && <Tag className="ml-2">Not online</Tag>}</span> },
            { head: "Category", cell: (p) => d.categories.find((c) => c.id === p.categoryId)?.name },
            { head: "Price", right: true, cell: (p) => p.variants.map((v) => <span key={v.id} className="block">{p.variants.length > 1 && <span className="text-ink-2">{v.name} </span>}{money(v.price)}</span>) },
            ...(cost ? [{ head: "Food cost", right: true, cell: (p: Product) => p.variants.map((v) => <span key={v.id} className="block">{v.unitCost === null ? <span className="text-ink-2">Not set</span> : `${money(v.unitCost)}${v.price ? ` (${Math.round((v.unitCost / v.price) * 100)}%)` : ""}`}</span>) }] : []),
            { head: "Available", cell: (p) => <Button size="sm" busy={busy} aria-pressed={p.isAvailable} className={p.isAvailable ? "text-leaf" : "text-chilli"} onClick={() => void run(async () => { await api(`/api/menu/products/${p.id}`, "PATCH", { isAvailable: !p.isAvailable }); await reload(); })}>{p.isAvailable ? "Available" : "Sold out"}</Button> },
            ...(manage ? [{ head: "", right: true, cell: (p: Product) => <><Button variant="ghost" size="icon" aria-label={`Edit ${p.name}`} onClick={() => setEdit({ kind: "product", product: p })}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`Remove ${p.name}`} onClick={() => remove(`/api/menu/products/${p.id}`, p.name)}><Trash2 className="size-4" /></Button></> }] : []),
          ]} /></Card>
        </>
      )}
      {tab === "categories" && <Card><DataTable rows={d.categories} id={(c) => c.id} empty="No categories" cols={[{ head: "Category", cell: (c) => <span className="flex items-center gap-2 font-semibold"><span className="size-3 rounded-full" style={{ background: c.color }} />{c.name}{!c.isActive && <Tag>Off</Tag>}</span> }, { head: "Items", right: true, cell: (c) => d.products.filter((p) => p.categoryId === c.id).length }, { head: "Order", right: true, cell: (c) => c.sortOrder }, { head: "", right: true, cell: (c) => <><Button variant="ghost" size="icon" aria-label={`Edit ${c.name}`} onClick={() => setEdit({ kind: "category", category: c })}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`Remove ${c.name}`} onClick={() => remove(`/api/menu/categories/${c.id}`, c.name)}><Trash2 className="size-4" /></Button></> }]} /></Card>}
      {tab === "extras" && <Card><DataTable rows={d.addons} id={(a) => a.id} empty="No extras yet" cols={[{ head: "Extra", cell: (a) => <span className="font-semibold">{a.name}{!a.isActive && <Tag className="ml-2">Off</Tag>}</span> }, { head: "Price", right: true, cell: (a) => money(a.price) }, { head: "Used on", right: true, cell: (a) => `${d.products.filter((p) => p.addonIds.includes(a.id)).length} items` }, { head: "", right: true, cell: (a) => <><Button variant="ghost" size="icon" aria-label={`Edit ${a.name}`} onClick={() => setEdit({ kind: "addon", addon: a })}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`Remove ${a.name}`} onClick={() => remove(`/api/menu/addons/${a.id}`, a.name)}><Trash2 className="size-4" /></Button></> }]} /></Card>}
      <Dialog open={!!edit} onClose={() => setEdit(null)} size={edit?.kind === "product" ? "lg" : "md"} title={`${edit?.product || edit?.category || edit?.addon ? "Edit" : "Add"} ${{ product: "item", category: "category", addon: "extra" }[edit?.kind ?? "product"]}`}>
        {edit?.kind === "product" && <ProductForm d={d} p={edit.product} onDone={() => { setEdit(null); void reload(); }} />}
        {edit?.kind === "category" && <CategoryForm c={edit.category} next={d.categories.length + 1} onDone={() => { setEdit(null); void reload(); }} />}
        {edit?.kind === "addon" && <AddonForm a={edit.addon} ingredients={d.ingredients} onDone={() => { setEdit(null); void reload(); }} />}
      </Dialog>
    </Page>
  );
}

type VRow = { id: string | null; name: string; price: number | null; cost: number | null; isAvailable: boolean; recipe: RecipeRow[] };
function ProductForm({ d, p, onDone }: { d: Data; p?: Product; onDone: () => void }) {
  const { can, currency } = useSession(), { busy, run } = useAction();
  const [f, setF] = useState({ name: p?.name ?? "", description: p?.description ?? "", categoryId: p?.categoryId ?? d.categories[0]?.id ?? "", imageId: p?.imageId ?? null, isAvailable: p?.isAvailable ?? true, isHidden: p?.isHidden ?? false, showOnline: p?.showOnline ?? true, isCombo: p?.isCombo ?? false, sortOrder: p?.sortOrder ?? 0 });
  const [vs, setVs] = useState<VRow[]>(p?.variants.map((v) => ({ id: v.id, name: v.name, price: v.price, cost: v.cost, isAvailable: v.isAvailable, recipe: v.recipe })) ?? [{ id: null, name: "Regular", price: null, cost: null, isAvailable: true, recipe: [] }]);
  const [addonIds, setAddons] = useState(p?.addonIds ?? []), [combo, setCombo] = useState<{ variantId: string; quantity: number | null }[]>(p?.comboItems.map((c) => ({ variantId: c.variantId, quantity: c.quantity })) ?? []);
  const setV = (i: number, x: Partial<VRow>) => setVs(vs.map((v, j) => (j === i ? { ...v, ...x } : v)));
  const parts = d.products.filter((x) => !x.isCombo && x.id !== p?.id).flatMap((x) => x.variants.map((v) => ({ id: v.id, label: x.variants.length > 1 ? `${x.name}, ${v.name}` : x.name })));
  return (
    <form className="space-y-5" onSubmit={(e) => {
      e.preventDefault();
      const body = { ...f, variants: vs.map((v) => ({ ...v, name: v.name.trim() || "Regular", price: v.price ?? 0, recipe: cleanRecipe(v.recipe) })), addonIds, comboItems: f.isCombo ? combo.filter((c) => c.variantId && c.quantity) : [] };
      void run(() => api(p ? `/api/menu/products/${p.id}` : "/api/menu/products", p ? "PUT" : "POST", body), "Saved").then((r) => r && onDone());
    }}>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Name"><Input required autoFocus={!p} maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Category"><Select required value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field></div>
      <Field label="Description" hint="Shown to customers online"><Textarea maxLength={300} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {f.imageId && <img src={`/api/media/${f.imageId}`} alt="" className="h-16 w-24 rounded-lg object-cover" />}
        <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 font-semibold hover:bg-raised"><ImagePlus className="size-4" />{f.imageId ? "Change photo" : "Add photo"}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) void run(() => upload(file, "product")).then((r) => r && setF((x) => ({ ...x, imageId: r.id }))); }} /></label>
        {f.imageId && <Button variant="ghost" onClick={() => setF({ ...f, imageId: null })}>Remove</Button>}
      </div>
      <fieldset className="space-y-3"><legend className="mb-2 font-bold">Prices and sizes</legend>
        {vs.map((v, i) => (
          <div key={v.id ?? `new-${i}`} className="space-y-3 rounded-xl border bg-raised p-3">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Size name" className="min-w-32 flex-1"><Input value={v.name} maxLength={80} onChange={(e) => setV(i, { name: e.target.value })} /></Field><Field label="Price" className="w-36"><MoneyInput required prefix={currency} value={v.price} onChange={(price) => setV(i, { price })} /></Field>
              {can("costs.view") && !v.recipe.length && !f.isCombo && <Field label="Cost" className="w-36"><MoneyInput prefix={currency} placeholder="Optional" value={v.cost} onChange={(cost) => setV(i, { cost })} /></Field>}
              {vs.length > 1 && <><Button className={v.isAvailable ? "text-leaf" : "text-chilli"} aria-pressed={v.isAvailable} onClick={() => setV(i, { isAvailable: !v.isAvailable })}>{v.isAvailable ? "Available" : "Sold out"}</Button><Button variant="ghost" size="icon" aria-label={`Remove size ${v.name}`} onClick={() => setVs(vs.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button></>}
            </div>
            <details><summary className="text-sm font-semibold">Recipe{v.recipe.length > 0 && ` (${v.recipe.length} ${v.recipe.length === 1 ? "ingredient" : "ingredients"})`}</summary><div className="pt-2"><RecipeEditor value={v.recipe} onChange={(recipe) => setV(i, { recipe })} ingredients={d.ingredients} /></div></details>
          </div>
        ))}
        <Button size="sm" onClick={() => setVs([...vs, { id: null, name: "", price: null, cost: null, isAvailable: true, recipe: [] }])}><Plus className="size-4" />Add a size</Button>
      </fieldset>
      {d.addons.length > 0 && <fieldset><legend className="mb-2 font-bold">Extras offered with this item</legend><div className="flex flex-wrap gap-2">{d.addons.map((a) => <label key={a.id} className="flex h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 has-checked:border-ink has-checked:bg-crust-soft"><input type="checkbox" className="size-4 accent-[#c4231b]" checked={addonIds.includes(a.id)} onChange={(e) => setAddons(e.target.checked ? [...addonIds, a.id] : addonIds.filter((x) => x !== a.id))} />{a.name}</label>)}</div></fieldset>}
      <div className="rounded-xl border p-3"><Toggle label="This is a combo or deal" hint="Built from other items. Their recipes are used for stock and cost." checked={f.isCombo} onChange={(isCombo) => setF({ ...f, isCombo })} />
        {f.isCombo && <div className="mt-2 space-y-2">{combo.map((c, i) => <div key={i} className="flex items-center gap-2"><Select aria-label="Combo item" className="min-w-0 flex-1" value={c.variantId} onChange={(e) => setCombo(combo.map((x, j) => (j === i ? { ...x, variantId: e.target.value } : x)))}><option value="">Choose an item</option>{parts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</Select><span className="w-20"><NumberInput aria-label="Quantity" value={c.quantity} onChange={(q) => setCombo(combo.map((x, j) => (j === i ? { ...x, quantity: q === null ? null : Math.round(q) } : x)))} /></span><Button variant="ghost" size="icon" aria-label="Remove from combo" onClick={() => setCombo(combo.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button></div>)}<Button size="sm" onClick={() => setCombo([...combo, { variantId: "", quantity: 1 }])}><Plus className="size-4" />Add combo item</Button></div>}
      </div>
      <div><Toggle label="Available" hint="Turn off when sold out" checked={f.isAvailable} onChange={(isAvailable) => setF({ ...f, isAvailable })} /><Toggle label="Show to online customers" checked={f.showOnline} onChange={(showOnline) => setF({ ...f, showOnline })} /><Toggle label="Hide from ordering" hint="Removes it from the POS and online menu for now" checked={f.isHidden} onChange={(isHidden) => setF({ ...f, isHidden })} /></div>
      <Field label="Position in category" hint="Lower numbers come first" className="w-48"><NumberInput value={f.sortOrder} onChange={(n) => setF({ ...f, sortOrder: Math.round(n ?? 0) })} /></Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Save item</Button>
    </form>
  );
}
function CategoryForm({ c, next, onDone }: { c?: Category; next: number; onDone: () => void }) {
  const { busy, run } = useAction(), [f, setF] = useState({ name: c?.name ?? "", color: c?.color ?? "#f2a600", sortOrder: c?.sortOrder ?? next, isActive: c?.isActive ?? true });
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(c ? `/api/menu/categories/${c.id}` : "/api/menu/categories", c ? "PUT" : "POST", f), "Saved").then((r) => r && onDone()); }}><Field label="Name"><Input required autoFocus maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><div className="grid grid-cols-2 gap-4"><Field label="Color"><Input type="color" className="p-1" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></Field><Field label="Position"><NumberInput value={f.sortOrder} onChange={(n) => setF({ ...f, sortOrder: Math.round(n ?? 0) })} /></Field></div><Toggle label="Show this category" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /><Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Save category</Button></form>;
}
function AddonForm({ a, ingredients, onDone }: { a?: Addon; ingredients: Ingredient[]; onDone: () => void }) {
  const { can, currency } = useSession(), { busy, run } = useAction();
  const [f, setF] = useState({ name: a?.name ?? "", price: a?.price ?? (null as number | null), cost: a?.cost ?? null, isActive: a?.isActive ?? true }), [recipe, setRecipe] = useState<RecipeRow[]>(a?.recipe ?? []);
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => api(a ? `/api/menu/addons/${a.id}` : "/api/menu/addons", a ? "PUT" : "POST", { ...f, price: f.price ?? 0, recipe: cleanRecipe(recipe) }), "Saved").then((r) => r && onDone()); }}><Field label="Name"><Input required autoFocus maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><div className="grid grid-cols-2 gap-4"><Field label="Price"><MoneyInput required prefix={currency} value={f.price} onChange={(price) => setF({ ...f, price })} /></Field>{can("costs.view") && !recipe.length && <Field label="Cost"><MoneyInput prefix={currency} placeholder="Optional" value={f.cost} onChange={(cost) => setF({ ...f, cost })} /></Field>}</div><div><p className="mb-1.5 text-sm font-medium">Recipe</p><RecipeEditor value={recipe} onChange={setRecipe} ingredients={ingredients} /></div><Toggle label="Offer this extra" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /><Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>Save extra</Button></form>;
}
