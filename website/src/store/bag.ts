import { isRecord } from '@shared/api/client';
import { createStored } from './local-list';

/** A guest's line. What it costs always comes from the server. */
export interface BagLine {
  variantId: string;
  quantity: number;
  addOns?: readonly string[];
  /** What the guest last saw, to tell that it changed or is gone. */
  seen?: Seen;
}

export interface Seen {
  name: string;
  price: number;
}

export type AddResult = { ok: true } | { ok: false; reason: 'out-of-stock' | 'limit' | 'full' };

export interface Bag {
  lines: () => readonly BagLine[];
  quantityOf: (variantId: string) => number;
  /** Add-ons that are given replace those of the line. */
  add: (variant: { id: string; stock: number }, quantity: number, extra?: Pick<BagLine, 'addOns' | 'seen'>) => AddResult;
  /** Changes a line that is there. */
  change: (variantId: string, part: Partial<Omit<BagLine, 'variantId'>>) => void;
  remove: (variantId: string) => void;
  clear: () => void;
  subscribe: (listener: () => void) => () => void;
}

const MAX_LINES = 100;
const MAX_QUANTITY = 999;
/** Those the server knows: anything else would make it refuse the whole bag. */
const ADD_ONS = ['fallPico', 'underskirt'];
const ID = /^[0-9a-f]{24}$/;

const parseAddOns = (data: unknown): string[] =>
  Array.isArray(data)
    ? [...new Set((data as unknown[]).filter((v): v is string => typeof v === 'string' && ADD_ONS.includes(v)))]
    : [];

function parseSeen(data: unknown): Seen | null {
  if (!isRecord(data) || typeof data.name !== 'string' || data.name.length > 200) return null;
  return typeof data.price === 'number' && Number.isSafeInteger(data.price) ? { name: data.name, price: data.price } : null;
}

export function parseLines(data: unknown): readonly BagLine[] {
  if (!Array.isArray(data)) return [];
  const lines = new Map<string, BagLine>();
  for (const item of data as unknown[]) {
    if (!isRecord(item)) continue;
    const { variantId, quantity } = item;
    if (typeof variantId !== 'string' || !ID.test(variantId) || lines.has(variantId)) continue;
    if (typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1) continue;
    if (lines.size >= MAX_LINES) break;
    const addOns = parseAddOns(item.addOns);
    const seen = parseSeen(item.seen);
    lines.set(variantId, { variantId, quantity: Math.min(quantity, MAX_QUANTITY), ...(addOns.length > 0 ? { addOns } : {}), ...(seen ? { seen } : {}) });
  }
  return [...lines.values()];
}

const stored = createStored('store.bag', parseLines);

export const bag: Bag = {
  lines: () => stored.get(),
  subscribe: (listener) => stored.subscribe(listener),
  quantityOf: (variantId) => stored.get().find((l) => l.variantId === variantId)?.quantity ?? 0,
  add(variant, quantity, extra = {}) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return { ok: false, reason: 'limit' };
    if (variant.stock < 1) return { ok: false, reason: 'out-of-stock' };
    const lines = stored.get();
    const existing = bag.quantityOf(variant.id);
    if (existing + quantity > Math.min(variant.stock, MAX_QUANTITY)) return { ok: false, reason: 'limit' };
    if (existing === 0 && lines.length >= MAX_LINES) return { ok: false, reason: 'full' };
    const before = lines.find((l) => l.variantId === variant.id);
    const line = { ...before, ...extra, variantId: variant.id, quantity: existing + quantity };
    stored.set(before ? lines.map((l) => (l === before ? line : l)) : [...lines, line]);
    return { ok: true };
  },
  change(variantId, part) {
    stored.set(stored.get().map((l) => (l.variantId === variantId ? { ...l, ...part } : l)));
  },
  remove(variantId) {
    stored.set(stored.get().filter((l) => l.variantId !== variantId));
  },
  clear: () => stored.set([]),
};
