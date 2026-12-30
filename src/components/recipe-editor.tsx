"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button, NumberInput, Select } from "@/components/ui";

export type RecipeRow = { inventoryItemId: string; quantity: number | null };
export type Ingredient = { id: string; name: string; unit: string };
export function RecipeEditor({ value, onChange, ingredients }: { value: RecipeRow[]; onChange: (r: RecipeRow[]) => void; ingredients: Ingredient[] }) {
  if (!ingredients.length) return <p className="text-sm text-ink-2">Add stock items on the Inventory screen to build a recipe.</p>;
  return (
    <div className="space-y-2">
      {value.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <Select aria-label="Ingredient" className="min-w-0 flex-1" value={r.inventoryItemId} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, inventoryItemId: e.target.value } : x)))}><option value="">Choose an ingredient</option>{ingredients.map((g) => <option key={g.id} value={g.id} disabled={value.some((x, j) => j !== i && x.inventoryItemId === g.id)}>{g.name}</option>)}</Select>
          <span className="w-24"><NumberInput aria-label="Quantity used" value={r.quantity} onChange={(quantity) => onChange(value.map((x, j) => (j === i ? { ...x, quantity } : x)))} /></span><span className="w-10 text-sm text-ink-2">{ingredients.find((g) => g.id === r.inventoryItemId)?.unit}</span>
          <Button variant="ghost" size="icon" aria-label="Remove ingredient" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
        </div>
      ))}
      <Button size="sm" onClick={() => onChange([...value, { inventoryItemId: "", quantity: null }])}><Plus className="size-4" />Add ingredient</Button>
    </div>
  );
}
export const cleanRecipe = (r: RecipeRow[]) => r.filter((x) => x.inventoryItemId && x.quantity);
