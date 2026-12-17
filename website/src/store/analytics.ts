declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

interface AnalyticsItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity?: number;
}

const toUnits = (paise: number) => Number((paise / 100).toFixed(2));

function sendEvent(name: string, params: Record<string, unknown>): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  try {
    window.gtag('event', name, params);
  } catch {
    // Analytics must never interrupt shopping.
  }
}

export function trackViewItem(item: { id: string; name: string; pricePaise: number; currency?: string }): void {
  const value = toUnits(item.pricePaise);
  sendEvent('view_item', {
    currency: item.currency ?? 'INR',
    value,
    items: [{ item_id: item.id, item_name: item.name, price: value, quantity: 1 }],
  });
}

export function trackAddToCart(item: {
  id: string;
  name: string;
  pricePaise: number;
  quantity: number;
  currency?: string;
}): void {
  const price = toUnits(item.pricePaise);
  sendEvent('add_to_cart', {
    currency: item.currency ?? 'INR',
    value: toUnits(item.pricePaise * item.quantity),
    items: [{ item_id: item.id, item_name: item.name, price, quantity: item.quantity }],
  });
}

export function trackBeginCheckout(payload: {
  valuePaise: number;
  currency?: string;
  items: { id: string; name: string; pricePaise: number; quantity: number }[];
}): void {
  const items: AnalyticsItem[] = payload.items.map((item) => ({
    item_id: item.id,
    item_name: item.name,
    price: toUnits(item.pricePaise),
    quantity: item.quantity,
  }));
  sendEvent('begin_checkout', {
    currency: payload.currency ?? 'INR',
    value: toUnits(payload.valuePaise),
    items,
  });
}

export function trackPurchase(payload: {
  transactionId: string;
  valuePaise: number;
  currency?: string;
  items: { id: string; name: string; pricePaise: number; quantity: number }[];
}): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  const dedupeKey = `kc_ga_purchase_${payload.transactionId}`;
  try {
    if (window.sessionStorage.getItem(dedupeKey)) return;
    window.sessionStorage.setItem(dedupeKey, '1');
  } catch {
    // Ignore storage errors in private mode.
  }
  const items: AnalyticsItem[] = payload.items.map((item) => ({
    item_id: item.id,
    item_name: item.name,
    price: toUnits(item.pricePaise),
    quantity: item.quantity,
  }));
  sendEvent('purchase', {
    transaction_id: payload.transactionId,
    currency: payload.currency ?? 'INR',
    value: toUnits(payload.valuePaise),
    items,
  });
}
