import { isRecord } from '@shared/api/client';
import { createStored } from './local-list';

/** Never a price: prices always come from the server. */
export interface BagLine {
  variantId: string;
  quantity: number;
}

export type AddResult = { ok: true } | { ok: false; reason: 'out-of-stock' | 'limit' | 'full' };

/** S06 replaces the local implementation behind this interface. */
export interface Bag {
  lines: () => readonly BagLine[];
  quantityOf: (variantId: string) => number;
  add: (variant: { id: string; stock: number }, quantity: number) => AddResult;
  subscribe: (listener: () => void) => () => void;
}

const MAX_LINES = 100;
const ID = /^[0-9a-f]{24}$/;

function parseLines(data: unknown): readonly BagLine[] {
  if (!Array.isArray(data)) return [];
  const lines = new Map<string, number>();
  for (const item of data as unknown[]) {
    if (!isRecord(item)) continue;
    const { variantId, quantity } = item;
    if (typeof variantId !== 'string' || !ID.test(variantId) || lines.has(variantId)) continue;
    if (typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1) continue;
    if (lines.size < MAX_LINES) lines.set(variantId, quantity);
  }
  return [...lines].map(([variantId, quantity]) => ({ variantId, quantity }));
}

const stored = createStored('store.bag', parseLines);

export const bag: Bag = {
  lines: () => stored.get(),
  subscribe: (listener) => stored.subscribe(listener),
  quantityOf: (variantId) => stored.get().find((l) => l.variantId === variantId)?.quantity ?? 0,
  add(variant, quantity) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return { ok: false, reason: 'limit' };
    if (variant.stock < 1) return { ok: false, reason: 'out-of-stock' };
    const lines = stored.get();
    const existing = bag.quantityOf(variant.id);
    if (existing + quantity > variant.stock) return { ok: false, reason: 'limit' };
    if (existing === 0 && lines.length >= MAX_LINES) return { ok: false, reason: 'full' };
    const others = lines.filter((l) => l.variantId !== variant.id);
    stored.set([...others, { variantId: variant.id, quantity: existing + quantity }]);
    return { ok: true };
  },
};
