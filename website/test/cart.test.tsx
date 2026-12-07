import { QueryClientProvider } from '@tanstack/react-query';
import { setCsrfToken } from '@shared/api/client';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CartItem, CartLine } from '../src/api/cart';
import { bag, type BagLine } from '../src/store/bag';
import { clearGuest, guestCoupon, hasGuestData, pending, takeGuestData } from '../src/store/guest';
import { wishlist } from '../src/store/wishlist';
import { routes } from '../src/routes';
import './pages';

const id = (n: number) => String(n).padStart(24, '0');
const A = { phone: '+919876543210', name: 'Asha', email: '', age: null, gender: null, hasPhoto: false };
const B = { ...A, phone: '+919876543211', name: 'Bina' };

const item: CartItem = {
  name: 'Red saree', slug: 'red-saree', sku: 'RED-1', colour: 'Red', size: 'M', image: null, price: 100_000, mrp: 150_000, stock: 5,
  addOns: [{ id: 'fallPico', label: 'Fall & Pico', fee: 5_000 }],
};
const cartLine = (extra: Partial<CartLine> = {}): CartLine => ({
  variantId: id(1), quantity: 2, addOns: [], item, counted: 2, lineTotal: 200_000, problem: null, seen: { name: 'Red saree', price: 100_000 }, ...extra,
});
const summary = { mrpTotal: 300_000, savings: 100_000, addOnTotal: 0, subtotal: 200_000, discount: 0, tax: null, shipping: null, total: 200_000 };
const cart = (lines: CartLine[] = [cartLine()], extra: object = {}) => ({
  lines, quantity: lines.reduce((n, l) => n + l.counted, 0), summary, coupon: null, ...extra,
});
const wish = {
  id: id(7), name: 'Wished saree', slug: 'wished', fabric: '', price: 100, mrp: 100, flags: [], rating: { average: 0, count: 0 }, image: null, inStock: true,
};

interface Call {
  key: string;
  body: unknown;
  csrf: string | null;
}
type Reply = (body: unknown) => Response | Promise<Response>;
let replies: Record<string, Reply>;
let calls: Call[];
const called = (key: string) => calls.filter((c) => c.key === key);
const refuse = (status: number, code: string, message: string) => () => Response.json({ error: { code, message } }, { status });
const session = (customer: object | null) => () => Response.json({ customer, csrfToken: customer && 'csrf' });
const empty = () => new Response(null, { status: 204 });

beforeEach(() => {
  localStorage.clear();
  clearGuest();
  setCsrfToken(null);
  calls = [];
  replies = {
    'GET /config/public': () => Response.json({ storeName: 'Test Store', currency: 'INR', signIn: { provider: 'code' } }),
    'GET /categories': () => Response.json({ items: [] }),
    'GET /settings/public': () => Response.json({ tagline: '', description: '', searchHints: [], social: {} }),
    'GET /auth/session': session(null),
    'GET /coupons': () => Response.json({ items: [] }),
    'POST /cart/price': () => Response.json(cart()),
    'GET /cart': () => Response.json(cart()),
    'GET /wishlist': () => Response.json({ ids: [] }),
    'POST /wishlist/products': () => Response.json({ items: [{ id: wish.id, product: wish }] }),
    'POST /cart/merge': () => Response.json({ reduced: false }),
  };
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ key, body, csrf: new Headers(init.headers).get('x-csrf-token') });
    return Promise.resolve((replies[key] ?? refuse(404, 'NOT_FOUND', `No reply for ${key}`))(body));
  }));
});

function open(path = '/cart') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}
const guestLine = (extra: Partial<BagLine> = {}) =>
  localStorage.setItem('store.bag', JSON.stringify([{ variantId: id(1), quantity: 2, seen: { name: 'Red saree', price: 100_000 }, ...extra }]));
const list = async () => within(await screen.findByRole('list', { name: 'Products in your bag' }));

describe('what the browser keeps', () => {
  it.each([
    '{', 'null', '"x"', '[null, 5, {}]', '{"lines":[]}', `[{"variantId":"x","quantity":1}]`,
    `[{"variantId":"${id(1)}","quantity":-1}]`, `[{"variantId":"${id(1)}","quantity":1e400}]`,
  ])('ignores the damaged bag %s', (raw) => {
    localStorage.setItem('store.bag', raw);
    localStorage.setItem('store.pending', raw);
    localStorage.setItem('store.wishlist', raw);
    localStorage.setItem('store.coupon', raw);
    expect(bag.lines()).toEqual([]);
    expect(pending.get()).toBeNull();
    expect(hasGuestData()).toBe(false);
  });

  it('reads the old format and drops what the server would refuse', () => {
    localStorage.setItem('store.bag', JSON.stringify([
      { variantId: id(1), quantity: 5000, addOns: ['fallPico', 'free', 'fallPico', 1], seen: { name: 1, price: 'x' }, price: 1 },
      { variantId: id(2), quantity: 1 },
    ]));
    expect(bag.lines()).toEqual([{ variantId: id(1), quantity: 999, addOns: ['fallPico'] }, { variantId: id(2), quantity: 1 }]);
  });

  it('is put aside once, under one id', () => {
    guestLine();
    wishlist.toggle(id(7));
    const taken = takeGuestData();
    expect(taken).toMatchObject({ lines: [{ variantId: id(1) }], wishlist: [id(7)] });
    expect(bag.lines()).toEqual([]);
    guestLine();
    expect(takeGuestData()?.id).toBe(taken?.id);
    pending.set(null);
    expect(takeGuestData()?.id).not.toBe(taken?.id);
  });
});

describe('a guest\'s bag', () => {
  it('is empty without asking the server', async () => {
    open();
    expect(await screen.findByText('Your bag is empty')).toBeTruthy();
    expect(called('POST /cart/price')).toEqual([]);
  });

  it('shows what the server says, and sends no price', async () => {
    guestLine({ addOns: ['fallPico'] });
    open();
    expect((await list()).getByRole('link', { name: 'Red saree' }).getAttribute('href')).toBe('/product/red-saree?variant=RED-1');
    expect(screen.getByText('Calculated at checkout')).toBeTruthy();
    expect(screen.getByText('Total before shipping').nextElementSibling?.textContent).toBe('₹2,000');
    expect(screen.getByRole('link', { name: 'Checkout' }).getAttribute('href')).toBe('/checkout');
    expect(called('POST /cart/price')[0]?.body).toEqual({ lines: [{ variantId: id(1), quantity: 2, addOns: ['fallPico'] }], coupon: null });
    expect(screen.getByRole('link', { name: 'Cart, 2 items' })).toBeTruthy();
  });

  it('changes quantity and add-ons, and removes', async () => {
    guestLine();
    open();
    await userEvent.click((await list()).getByRole('button', { name: 'Increase quantity' }));
    expect(bag.quantityOf(id(1))).toBe(3);
    await userEvent.click(screen.getByRole('checkbox', { name: /Fall & Pico \(\+₹50\)/ }));
    expect(bag.lines()[0]?.addOns).toEqual(['fallPico']);
    await userEvent.click(screen.getByRole('button', { name: 'Remove Red saree, Red, M' }));
    expect(await screen.findByText('Your bag is empty')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Your bag');
  });

  it('marks what cannot be bought', async () => {
    guestLine();
    replies['POST /cart/price'] = () => Response.json(cart([
      cartLine({ item: null, counted: 0, lineTotal: 0, problem: 'unavailable' }),
    ]));
    open();
    expect((await list()).getByText('Red saree')).toBeTruthy();
    expect(screen.getByText(/No longer available/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Checkout' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Cart' })).toBeTruthy();
  });

  it('marks too little stock and offers the rest', async () => {
    guestLine({ quantity: 5 });
    replies['POST /cart/price'] = () => Response.json(cart([
      cartLine({ quantity: 5, counted: 2, problem: 'quantity', item: { ...item, stock: 2 } }),
    ]));
    open();
    expect(await screen.findByText('Only 2 left, so 2 of 5 are counted.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Set to 2' }));
    expect(bag.quantityOf(id(1))).toBe(2);
  });

  it('shows a changed price until it was read', async () => {
    guestLine({ seen: { name: 'Red saree', price: 90_000 } });
    open();
    expect(await screen.findByText('The price changed from ₹900 to ₹1,000.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(screen.queryByText(/The price changed/)).toBeNull();
    expect(bag.lines()[0]?.seen?.price).toBe(100_000);
  });

  it('shows an error and recovers', async () => {
    guestLine();
    replies['POST /cart/price'] = refuse(400, 'X', 'x');
    open();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    replies['POST /cart/price'] = () => Response.json(cart());
    await userEvent.click(retry);
    expect(await list()).toBeTruthy();
  });

  it('shows tax, savings, add-ons and discount', async () => {
    guestLine();
    replies['POST /cart/price'] = () => Response.json(cart([cartLine()], {
      summary: { ...summary, addOnTotal: 10_000, discount: 20_000, tax: { label: 'GST', rate: 1_250, amount: 26_250 }, shipping: 5_000, total: 1 },
      coupon: { code: 'TEN', description: '', minOrder: 0, problem: null },
    }));
    open();
    await list();
    const value = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect([value('Savings'), value('Add-ons'), value('Coupon TEN'), value('GST (12.5%)'), value('Shipping'), value('Total')])
      .toEqual(['−₹1,000', '₹100', '−₹200', '₹262.50', '₹50', '₹0.01']);
  });

  it('survives a wrong answer', async () => {
    guestLine();
    replies['POST /cart/price'] = () => Response.json({ lines: 'x' });
    open();
    expect(await screen.findByText('Your bag could not be loaded', undefined, { timeout: 5000 })).toBeTruthy();
  });
});

describe('coupons', () => {
  const withCoupon = (problem: object | null) => (body: unknown) =>
    Response.json(cart([cartLine()], {
      coupon: (body as { coupon: string | null }).coupon && { code: 'SAVE', description: '', minOrder: 500_000, problem },
    }));
  const apply = async (code: string) => {
    await userEvent.type(await screen.findByLabelText('Coupon code'), code);
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
  };

  it('applies and removes a typed code', async () => {
    guestLine();
    replies['POST /cart/price'] = withCoupon(null);
    open();
    await apply(' save ');
    expect(await screen.findByText(/is applied/)).toBeTruthy();
    expect(guestCoupon.get()).toBe('SAVE');
    await userEvent.click(screen.getByRole('button', { name: 'Remove coupon' }));
    expect(await screen.findByLabelText('Coupon code')).toBeTruthy();
    expect(guestCoupon.get()).toBeNull();
  });

  it('does not keep a refused code', async () => {
    guestLine();
    replies['POST /cart/price'] = withCoupon({ code: 'INVALID', message: 'This code is not valid' });
    open();
    await apply('wrong');
    expect(await screen.findByText('This code is not valid')).toBeTruthy();
    expect(guestCoupon.get()).toBeNull();
  });

  it('checks the form first', async () => {
    guestLine();
    open();
    await apply('!!');
    expect(await screen.findByText('This code is not valid')).toBeTruthy();
    expect(called('POST /cart/price')).toHaveLength(1);
  });

  it('keeps a code that needs sign-in, and offers that', async () => {
    guestLine();
    replies['POST /cart/price'] = withCoupon({ code: 'SIGN_IN', message: 'Sign in to use this code' });
    open();
    await apply('welcome');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('dialog', { name: 'Sign in' })).toBeTruthy();
  });

  it('offers the public ones', async () => {
    guestLine();
    replies['POST /cart/price'] = withCoupon(null);
    replies['GET /coupons'] = () => Response.json({ items: [
      { code: 'SAVE', description: 'For you', kind: 'percentage', value: 1_050, minOrder: 500_000 },
    ] });
    open();
    await userEvent.click(await screen.findByRole('button', { name: /View coupons/i }));
    expect(await screen.findByText('10.5% off from ₹5,000')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Use SAVE' }));
    expect(await screen.findByText(/is applied/)).toBeTruthy();
  });

  it('explains a minimum that is no longer met', async () => {
    guestLine();
    guestCoupon.set('SAVE');
    replies['POST /cart/price'] = withCoupon({ code: 'MINIMUM', message: 'The order is too small for this code' });
    open();
    expect(await screen.findByText('The order is too small for this code: it starts at ₹5,000.')).toBeTruthy();
  });
});

describe('a customer\'s bag', () => {
  beforeEach(() => {
    replies['GET /auth/session'] = session(A);
  });

  it('comes from the server and changes there', async () => {
    replies[`PUT /cart/lines/${id(1)}`] = () => Response.json(cart([cartLine({ quantity: 3, counted: 3 })]));
    replies[`DELETE /cart/lines/${id(1)}`] = () => Response.json(cart([]));
    open();
    await userEvent.click((await list()).getByRole('button', { name: 'Increase quantity' }));
    expect(await screen.findByRole('link', { name: 'Cart, 3 items' })).toBeTruthy();
    expect(called(`PUT /cart/lines/${id(1)}`)).toEqual([
      { key: `PUT /cart/lines/${id(1)}`, body: { quantity: 3, addOns: [] }, csrf: 'csrf' },
    ]);
    await userEvent.click(screen.getByRole('button', { name: /^Remove Red/ }));
    expect(await screen.findByText('Your bag is empty')).toBeTruthy();
    expect(bag.lines()).toEqual([]);
    expect(called('POST /cart/price')).toEqual([]);
  });

  it('shows a refusal and the cart as it is', async () => {
    replies[`PUT /cart/lines/${id(1)}`] = refuse(409, 'NOT_ENOUGH_STOCK', 'There is not enough stock for that quantity');
    open();
    await userEvent.click((await list()).getByRole('button', { name: 'Increase quantity' }));
    expect(await screen.findByText('There is not enough stock for that quantity')).toBeTruthy();
    await waitFor(() => expect(called('GET /cart').length).toBe(2));
  });

  it('does not show an empty bag while the session is unknown', () => {
    replies['GET /auth/session'] = () => new Promise<Response>(() => undefined);
    open();
    expect(screen.getByRole('status', { name: 'Loading your bag' })).toBeTruthy();
    expect(screen.queryByText('Your bag is empty')).toBeNull();
  });
});

describe('merging', () => {
  const merges = () => called('POST /cart/merge').map((c) => c.body as { id: string; lines: unknown; wishlist: unknown; coupon: unknown });

  it('sends the guest\'s things once after sign-in and clears them', async () => {
    guestLine({ addOns: ['fallPico'] });
    wishlist.toggle(id(7));
    guestCoupon.set('SAVE');
    replies['GET /auth/session'] = session(A);
    open();
    await waitFor(() => expect(merges()).toHaveLength(1));
    expect(merges()[0]).toMatchObject({
      lines: [{ variantId: id(1), quantity: 2, addOns: ['fallPico'] }], wishlist: [id(7)], coupon: 'SAVE',
    });
    await waitFor(() => expect(hasGuestData()).toBe(false));
    expect(await list()).toBeTruthy();
    expect(merges()).toHaveLength(1);
  });

  it('sends nothing for a guest', async () => {
    guestLine();
    open();
    await list();
    expect(merges()).toEqual([]);
  });

  it('repeats a lost answer under the same id, then sends what came later under another', async () => {
    guestLine();
    replies['GET /auth/session'] = session(A);
    replies['POST /cart/merge'] = () => Promise.reject(new TypeError('network'));
    open();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    localStorage.setItem('store.bag', JSON.stringify([{ variantId: id(2), quantity: 1 }]));
    replies['POST /cart/merge'] = () => Response.json({ reduced: true });
    await userEvent.click(retry);
    expect(await screen.findByText(/reduced to what is available/)).toBeTruthy();
    const sent = merges();
    expect(new Set(sent.map((m) => m.id)).size).toBe(2);
    expect(sent[0]?.id).toBe(sent[1]?.id);
    expect(sent.at(-1)?.lines).toMatchObject([{ variantId: id(2) }]);
    expect(hasGuestData()).toBe(false);
  });

  it('does not get stuck on what the server cannot read', async () => {
    guestLine();
    replies['GET /auth/session'] = session(A);
    replies['POST /cart/merge'] = refuse(400, 'VALIDATION_FAILED', 'x');
    open();
    await list();
    await waitFor(() => expect(hasGuestData()).toBe(false));
    expect(merges()).toHaveLength(1);
  });
});

describe('the next person on the device', () => {
  it('finds nothing after signing out', async () => {
    replies['GET /auth/session'] = session(A);
    replies['POST /auth/sign-out'] = empty;
    replies['GET /home'] = () => Response.json({ sections: [] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const router = open('/account');
    expect(await screen.findByRole('link', { name: 'Cart, 2 items' })).toBeTruthy();
    guestLine(); // left by another tab
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(await screen.findByRole('link', { name: 'Cart' })).toBeTruthy();
    expect(hasGuestData()).toBe(false);
    await router.navigate('/cart');
    expect(await screen.findByText('Your bag is empty')).toBeTruthy();
  });

  it('sees only the own cart when another customer signed in elsewhere', async () => {
    replies['GET /auth/session'] = session(A);
    replies[`PUT /cart/lines/${id(1)}`] = refuse(403, 'CSRF_REFUSED', 'Please reload the page and try again');
    open();
    const line = await list();
    replies['GET /auth/session'] = session(B);
    replies['GET /cart'] = () => Response.json(cart([]));
    await userEvent.click(line.getByRole('button', { name: 'Increase quantity' }));
    expect(await screen.findByText('Your bag is empty')).toBeTruthy();
  });
});

describe('the wishlist page', () => {
  it('is empty, for guests without asking', async () => {
    open('/wishlist');
    expect(await screen.findByText('Your wishlist is empty')).toBeTruthy();
    expect(called('POST /wishlist/products')).toEqual([]);
  });

  it('shows and removes a guest\'s products', async () => {
    wishlist.toggle(id(7));
    open('/wishlist');
    expect(await screen.findByRole('link', { name: 'Wished saree' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Wished saree from your wishlist' }));
    expect(await screen.findByText('Your wishlist is empty')).toBeTruthy();
    expect(wishlist.productIds()).toEqual([]);
  });

  it('works on the server for a customer, also for a product that is gone', async () => {
    replies['GET /auth/session'] = session(A);
    replies['GET /wishlist'] = () => Response.json({ ids: [id(7)] });
    replies['POST /wishlist/products'] = () => Response.json({ items: [{ id: id(7), product: null }] });
    replies[`DELETE /wishlist/${id(7)}`] = () => Response.json({ ids: [] });
    open('/wishlist');
    expect(await screen.findByText('This product is no longer available.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Wishlist, 1 item' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /^Remove the product/ }));
    expect(await screen.findByText('Your wishlist is empty')).toBeTruthy();
    expect(called(`DELETE /wishlist/${id(7)}`)[0]?.csrf).toBe('csrf');
  });

  it('shows an error and recovers', async () => {
    wishlist.toggle(id(7));
    replies['POST /wishlist/products'] = refuse(400, 'X', 'x');
    open('/wishlist');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    replies['POST /wishlist/products'] = () => Response.json({ items: [{ id: wish.id, product: wish }] });
    await userEvent.click(retry);
    expect(await screen.findByRole('link', { name: 'Wished saree' })).toBeTruthy();
  });
});
