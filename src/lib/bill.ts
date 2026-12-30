type Line = { name: string; variant: string | null; addons: string[]; note: string | null; quantity: number; unitPrice: number; lineTotal: number; /** The order rows behind this line. */ ids?: string[] };

/** The same item ordered in two rounds is one line on the bill. Anything that differs stays separate. */
export function mergeLines<T extends Line>(lines: T[]): T[] {
  const out = new Map<string, T>();
  for (const l of lines) {
    const key = JSON.stringify([l.name, l.variant, [...l.addons].sort(), l.note, l.unitPrice]), same = out.get(key);
    out.set(key, same ? { ...same, quantity: same.quantity + l.quantity, lineTotal: same.lineTotal + l.lineTotal, ...(same.ids && l.ids ? { ids: [...same.ids, ...l.ids] } : {}) } : l);
  }
  return [...out.values()];
}
