import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Variant } from '../src/api/products';
import { apiQuery, type Filters, filtersPath, NO_FILTERS, readFilters } from '../src/catalogue/filters';
import { PRICE_BANDS, rupeesToPaise } from '../src/catalogue/price-bands';
import { chooseColour, chooseSize, colourOptions, pickVariant, sizeOptions } from '../src/catalogue/variants';
import { SearchForm } from '../src/layout/SearchForm';
import { routes } from '../src/routes';
import './pages';
import { bag } from '../src/store/bag';
import { wishlist } from '../src/store/wishlist';

const id = (n: number) => n.toString(16).padStart(24, '0');

const variant = (n: number, colour: string, size: string, stock: number, extra: Partial<Variant> = {}): Variant => ({
  id: id(n),
  colour: colour ? { name: colour, hex: '#112233' } : null,
  size,
  sku: `V${n}`,
  price: 100_000 + n * 100,
  mrp: 150_000,
  stock,
  image: null,
  ...extra,
});

const redS = variant(1, 'Red', 'S', 2);
const redM = variant(2, 'Red', 'M', 0);
const blueM = variant(3, 'Blue', 'M', 5, { image: '/blue.svg' });
const greenL = variant(4, 'Green', 'L', 0);
const uneven = [redS, redM, blueM, greenL];

beforeEach(() => {
  localStorage.clear();
});

describe('rupeesToPaise', () => {
  it.each(PRICE_BANDS.map((band) => [String(band), band * 100]))('%s', (rupees, paise) =>
    expect(rupeesToPaise(rupees)).toBe(paise));

  it.each(['', '0', '-1', '1.5', '1e3', 'abc', ' 5', '99999999', '٥'])('rejects "%s"', (value) =>
    expect(rupeesToPaise(value)).toBeNull());
});

describe('filters in the URL', () => {
  const read = (query: string) => readFilters(new URLSearchParams(query));

  it('survives a round trip', () => {
    const filters: Filters = {
      search: 'red & gold', category: 'silk', minPrice: '199', maxPrice: '999',
      flags: ['bestseller', 'festive'], sort: 'price-asc', page: 3,
    };
    const query = filtersPath(filters).split('?')[1] ?? '';
    expect(read(query)).toEqual(filters);
  });

  it('leaves defaults out', () => expect(filtersPath(NO_FILTERS)).toBe('/products'));

  it('keeps rupees in the URL and sends paise to the API', () => {
    const filters = read('maxPrice=499&minPrice=199');
    expect(filtersPath(filters)).toBe('/products?minPrice=199&maxPrice=499');
    const api = new URLSearchParams(apiQuery(filters));
    expect([api.get('minPrice'), api.get('maxPrice')]).toEqual(['19900', '49900']);
  });

  it.each([
    'page=0', 'page=-1', 'page=abc', 'sort=nope', 'flag=nope', 'category=Bad Slug', 'maxPrice=1.5',
    'maxPrice=0', 'search=%20%20', 'search=%00',
  ])('ignores %s', (query) => expect(read(query)).toEqual(NO_FILTERS));

  it('drops an impossible range and shortens long searches', () => {
    expect(read('minPrice=999&maxPrice=199')).toEqual({ ...NO_FILTERS, maxPrice: '199' });
    expect(read(`search=${'a'.repeat(300)}`).search).toHaveLength(100);
  });

  it('reads repeated and joined flags in one order', () => {
    expect(read('flag=festive&flag=bestseller').flags).toEqual(read('flag=bestseller,festive').flags);
  });
});

describe('variants', () => {
  it('starts with the URL variant, else the first in stock, else the first', () => {
    expect(pickVariant(uneven, 'V2')).toBe(redM);
    expect(pickVariant(uneven, 'unknown')).toBe(redS);
    expect(pickVariant([redM, greenL], null)).toBe(redM);
    expect(pickVariant([], null)).toBeUndefined();
  });

  const available = (options: { key: string; available: boolean }[]) =>
    options.filter((o) => o.available).map((o) => o.key);

  it('offers only combinations that exist in stock', () => {
    expect(available(colourOptions(uneven, redS))).toEqual(['Red', 'Blue']);
    expect(available(sizeOptions(uneven, redS))).toEqual(['S']);
    expect(available(sizeOptions(uneven, blueM))).toEqual(['M']);
  });

  it('cannot choose a missing or sold-out combination', () => {
    expect(chooseSize(uneven, redS, 'M')).toBe(redS);
    expect(chooseSize(uneven, redS, 'L')).toBe(redS);
    expect(chooseColour(uneven, redS, 'Green')).toBe(redS);
  });

  it('keeps the size when changing colour if it can', () => {
    const blueS = variant(5, 'Blue', 'S', 1);
    expect(chooseColour([redS, blueM, blueS], redS, 'Blue')).toBe(blueS);
    expect(chooseColour(uneven, redS, 'Blue')).toBe(blueM);
  });

  it('shows no choice where there is none', () => {
    const only = variant(9, '', '', 1);
    expect(colourOptions([only], only)).toEqual([]);
    expect(sizeOptions([only], only)).toEqual([]);
  });

  it('handles 55 variants', () => {
    const many = Array.from({ length: 55 }, (_, i) => variant(i + 1, `C${i % 11}`, `S${Math.floor(i / 11)}`, 1));
    expect(colourOptions(many, pickVariant(many, null) as Variant)).toHaveLength(11);
    expect(sizeOptions(many, many[0] as Variant)).toHaveLength(5);
  });
});

describe('bag', () => {
  it('stores the variant and quantity only', () => {
    expect(bag.add(blueM, 2)).toEqual({ ok: true });
    expect(bag.add(blueM, 1)).toEqual({ ok: true });
    expect(JSON.parse(localStorage.getItem('store.bag') ?? '')).toEqual([{ variantId: blueM.id, quantity: 3 }]);
  });

  it('refuses sold-out variants and more than the stock', () => {
    expect(bag.add(redM, 1)).toEqual({ ok: false, reason: 'out-of-stock' });
    expect(bag.add(redS, 3)).toEqual({ ok: false, reason: 'limit' });
    expect(bag.add(redS, 2)).toEqual({ ok: true });
    expect(bag.add(redS, 1)).toEqual({ ok: false, reason: 'limit' });
    for (const bad of [0, -1, 1.5, NaN]) expect(bag.add(blueM, bad)).toEqual({ ok: false, reason: 'limit' });
    expect(bag.lines()).toEqual([{ variantId: redS.id, quantity: 2 }]);
  });

  it.each(['not json', '{}', '[null, 1, {"variantId":"x","quantity":1}]', `[{"variantId":"${id(1)}","quantity":-4}]`])(
    'survives damaged storage: %s',
    (raw) => {
      localStorage.setItem('store.bag', raw);
      expect(bag.lines()).toEqual([]);
      expect(bag.add(redS, 1)).toEqual({ ok: true });
    },
  );

  it('works when storage is blocked', () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(bag.add(redS, 1)).toEqual({ ok: true });
    expect(bag.quantityOf(redS.id)).toBe(1);
    blocked.mockRestore();
    bag.add(blueM, 1);
    expect(JSON.parse(localStorage.getItem('store.bag') ?? '')).toHaveLength(2);
  });

  it('stays the same object until it changes', () => expect(bag.lines()).toBe(bag.lines()));
});

it('the wishlist toggles', () => {
  wishlist.toggle(id(1));
  expect(wishlist.productIds()).toEqual([id(1)]);
  wishlist.toggle(id(1));
  expect(wishlist.productIds()).toEqual([]);
});

const summary = (n: number) => ({
  id: id(n), name: `Product ${n}`, slug: `product-${n}`, fabric: 'Silk', price: 49_900, mrp: 99_900,
  flags: ['bestseller'], rating: { average: 0, count: 0 }, image: null, inStock: n !== 2,
});

const page = (items: unknown[], extra = {}) => ({
  items, page: 1, pageSize: 24, total: items.length, pageCount: items.length ? 1 : 0, ...extra,
});

const detail = (extra = {}) => ({
  id: id(100), name: 'Test Saree', slug: 'test-saree', sku: 'T', brand: '', description: 'Line one\nLine two',
  categories: [], fabric: '', zariType: '', sareeLength: '', blouseLength: '', hasBlousePiece: false,
  images: [], videoUrl: null, rating: { average: 0, count: 0 }, variants: uneven, addOns: [], ...extra,
});

const requested = () => vi.mocked(fetch).mock.calls.map(([url]) => (typeof url === 'string' ? url : ''));

let products: (query: URLSearchParams) => Response;
let product: () => Response;

beforeEach(() => {
  products = () => Response.json(page([summary(1), summary(2)]));
  product = () => Response.json(detail());
  vi.stubGlobal('fetch', vi.fn((input: string) => {
    const url = new URL(input, 'http://x');
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/categories') {
      const leaf = { name: 'Wedding', slug: 'wedding', children: [] };
      return Promise.resolve(Response.json({ items: [{ name: 'Silk', slug: 'silk', children: [leaf] }] }));
    }
    if (path === '/settings/public') return Promise.resolve(Response.json({ searchHints: [], social: {} }));
    if (path === '/products') return Promise.resolve(products(url.searchParams));
    if (path.startsWith('/products/')) return Promise.resolve(product());
    return Promise.resolve(Response.json({ storeName: 'Test Store', currency: 'INR' }));
  }));
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}
const where = (router: ReturnType<typeof open>) => router.state.location.pathname + router.state.location.search;
const main = () => within(screen.getByRole('main'));
const apiCalls = () =>
  requested().filter((url) => url.includes('/products?') && url.includes('sort='));

describe('listing page', () => {
  it('lists products, with stock state and saving', async () => {
    open('/products');
    expect(await main().findByRole('link', { name: 'Product 1' })).toBeTruthy();
    expect(main().getAllByText('50% off')).toHaveLength(2);
    expect(main().getAllByText('Out of stock')).toHaveLength(1);
    expect(main().getByText('2 products')).toBeTruthy();
  });

  it('puts filters in the URL, resets the page, and follows back and forward', async () => {
    const router = open('/products?page=2&sort=price-asc');
    await userEvent.click(await main().findByRole('radio', { name: 'Wedding' }));
    expect(where(router)).toBe('/products?category=wedding&sort=price-asc');
    await userEvent.click(main().getByRole('checkbox', { name: 'Festive' }));
    await userEvent.click(main().getByRole('radio', { name: 'Up to ₹499' }));
    const full = '/products?category=wedding&maxPrice=499&flag=festive&sort=price-asc';
    expect(where(router)).toBe(full);
    await waitFor(() => expect(apiCalls().at(-1)).toContain('maxPrice=49900'));

    await router.navigate(-1);
    await waitFor(() => expect(main().getByRole<HTMLInputElement>('radio', { name: 'Any price' }).checked).toBe(true));
    await router.navigate(-2);
    expect(where(router)).toBe('/products?page=2&sort=price-asc');
    await router.navigate(3);
    await waitFor(() => expect(main().getByRole<HTMLInputElement>('radio', { name: 'Up to ₹499' }).checked).toBe(true));
    expect(main().getByRole<HTMLInputElement>('checkbox', { name: 'Festive' }).checked).toBe(true);

    await userEvent.click(main().getByRole('button', { name: 'Reset filters' }));
    expect(where(router)).toBe('/products?sort=price-asc');
  });

  it('keeps filters in page links and the sort', async () => {
    products = () => Response.json(page([summary(1)], { total: 60, pageCount: 3 }));
    const router = open('/products?category=silk');
    const next = await main().findByRole('link', { name: 'Next' });
    expect(next.getAttribute('href')).toBe('/products?category=silk&page=2');
    await userEvent.selectOptions(main().getByLabelText('Sort by'), 'popularity');
    expect(where(router)).toBe('/products?category=silk&sort=popularity');
  });

  it('shows the category trail', async () => {
    open('/products?category=wedding');
    expect(await main().findByRole('heading', { level: 1, name: 'Wedding' })).toBeTruthy();
    const crumbs = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(crumbs.getByRole('link', { name: 'Silk' }).getAttribute('href')).toBe('/products?category=silk');
    await waitFor(() => expect(document.title).toBe('Wedding | Test Store'));
  });

  it('shows loading, empty, past-the-end, missing category and error states', async () => {
    open('/products');
    expect(screen.getByRole('status', { name: 'Loading products' })).toBeTruthy();
    cleanup();

    products = () => Response.json(page([]));
    open('/products?search=zzz');
    expect(await screen.findByText('No products found')).toBeTruthy();
    cleanup();

    products = () => Response.json(page([], { total: 5, pageCount: 1 }));
    open('/products?page=9');
    expect((await screen.findByRole('link', { name: 'Go to the first page' })).getAttribute('href')).toBe('/products');
    cleanup();

    products = () => Response.json({ error: { code: 'CATEGORY_NOT_FOUND' } }, { status: 404 });
    open('/products?category=gone');
    expect(await screen.findByText('This category is not available')).toBeTruthy();
    cleanup();

    products = () => Response.json({}, { status: 400 });
    open('/products');
    expect(await screen.findByText('Products could not be loaded')).toBeTruthy();
  });
});

describe('search suggestions', () => {
  function openSearch() {
    const router = createMemoryRouter([{ path: '*', element: <SearchForm hints={[]} /> }]);
    render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    return router;
  }

  it('waits for typing to stop and asks once', async () => {
    openSearch();
    await userEvent.type(screen.getByRole('combobox'), 'silk');
    await screen.findAllByRole('option');
    const calls = requested().filter((u) => u.includes('search='));
    expect(calls).toEqual(['/api/v1/products?search=silk&pageSize=6']);
  });

  it('works with the keyboard', async () => {
    const router = openSearch();
    const box = screen.getByRole('combobox');
    await userEvent.type(box, 'silk');
    expect(await screen.findAllByRole('option')).toHaveLength(3);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const active = document.getElementById(box.getAttribute('aria-activedescendant') ?? '');
    expect(active?.textContent).toContain('Product 2');
    await userEvent.keyboard('{Enter}');
    expect(where(router)).toBe('/product/product-2');
  });

  it('wraps to all results, and Escape closes', async () => {
    const router = openSearch();
    const box = screen.getByRole('combobox');
    await userEvent.type(box, 'silk');
    await screen.findAllByRole('option');
    await userEvent.keyboard('{Escape}');
    expect(box.getAttribute('aria-expanded')).toBe('false');
    await userEvent.type(box, 's');
    await screen.findAllByRole('option');
    await userEvent.keyboard('{ArrowUp}{Enter}');
    expect(where(router)).toBe('/products?search=silks');
  });

  it('says when nothing matches or the service fails', async () => {
    products = () => Response.json(page([]));
    openSearch();
    await userEvent.type(screen.getByRole('combobox'), 'zz');
    expect(await screen.findByText('No matching products')).toBeTruthy();
    products = () => Response.json({}, { status: 400 });
    await userEvent.type(screen.getByRole('combobox'), 'z');
    expect(await screen.findByText(/Suggestions are not available/)).toBeTruthy();
  });
});

describe('product page', () => {
  it('disables unavailable options and keeps the variant in the URL', async () => {
    const router = open('/product/test-saree');
    const red = await main().findByRole<HTMLInputElement>('radio', { name: 'Red' });
    expect(red.checked).toBe(true);
    expect(main().getByRole<HTMLInputElement>('radio', { name: /Green/ }).disabled).toBe(true);
    expect(main().getByRole<HTMLInputElement>('radio', { name: /^M/ }).disabled).toBe(true);
    expect(main().getByText('SKU: V1')).toBeTruthy();

    await userEvent.click(main().getByRole('radio', { name: 'Blue' }));
    expect(where(router)).toBe('/product/test-saree?variant=V3');
    expect(main().getByText('SKU: V3')).toBeTruthy();
    expect(main().getAllByText('₹1,003').length).toBeGreaterThan(0);
    expect(main().getByText('Only 5 left')).toBeTruthy();
    expect(main().getByRole('img', { name: 'Test Saree' }).getAttribute('src')).toBe('/blue.svg');
  });

  it('cannot add an out-of-stock variant reached by link', async () => {
    open('/product/test-saree?variant=V2');
    const buttons = await main().findAllByRole<HTMLButtonElement>('button', { name: 'Out of stock' });
    for (const button of buttons) {
      expect(button.disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(bag.lines()).toEqual([]);
  });

  it('adds the chosen quantity, offers both next steps, and stops at the stock', async () => {
    open('/product/test-saree');
    await userEvent.click(await main().findByRole('button', { name: 'Increase quantity' }));
    expect(main().getByRole<HTMLButtonElement>('button', { name: 'Increase quantity' }).disabled).toBe(true);
    await userEvent.click(main().getAllByRole('button', { name: 'Add to Bag' })[0] as HTMLElement);
    const dialog = within(await screen.findByRole('dialog', { name: 'Added to your bag' }));
    expect(dialog.getByRole('link', { name: 'Go to Cart' }).getAttribute('href')).toBe('/cart');
    await userEvent.click(dialog.getByRole('button', { name: 'Continue Shopping' }));
    expect(bag.lines()).toMatchObject([{ variantId: redS.id, quantity: 2 }]);
    expect(screen.getByRole('link', { name: 'Cart, 2 items' })).toBeTruthy();
    for (const button of main().getAllByRole<HTMLButtonElement>('button', { name: 'All stock is in your bag' })) {
      expect(button.disabled).toBe(true);
    }
  });

  it('toggles the wishlist', async () => {
    open('/product/test-saree');
    await userEvent.click(await main().findByRole('button', { name: 'Add to wishlist' }));
    expect(main().getByRole('button', { name: 'In your wishlist' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link', { name: 'Wishlist, 1 item' })).toBeTruthy();
  });

  it('copes with no colour, size, image, category or variants, and shows no reviews', async () => {
    product = () => Response.json(detail({ variants: [variant(1, '', '', 3)] }));
    open('/product/test-saree');
    expect(await main().findByRole('heading', { level: 1 })).toBeTruthy();
    expect(main().queryAllByRole('radio')).toHaveLength(0);
    expect(main().getByRole('img', { name: 'Test Saree' })).toBeTruthy();
    expect(main().queryByText(/review/)).toBeNull();
    cleanup();

    product = () => Response.json(detail({ variants: [] }));
    open('/product/test-saree');
    expect(await screen.findByText(/not available at the moment/)).toBeTruthy();
  });

  it('replaces an image that fails to load', async () => {
    product = () => Response.json(detail({ images: [{ url: '/broken.svg', alt: 'Front' }] }));
    open('/product/test-saree');
    const picture = await main().findByRole('img', { name: 'Front' });
    expect(main().getByRole('button', { name: 'Zoom image' })).toBeTruthy();
    fireEvent.error(picture);
    expect(main().getByRole('img', { name: 'Front' }).tagName).toBe('SPAN');
    expect(main().queryByRole('button', { name: 'Zoom image' })).toBeNull();
  });

  it('plays only its own video files inline', async () => {
    product = () => Response.json(detail({ videoUrl: '/v.webm' }));
    open('/product/test-saree');
    await userEvent.click(await main().findByRole('button', { name: 'Show video' }));
    expect(main().getByLabelText('Video of Test Saree').getAttribute('src')).toBe('/v.webm');
    cleanup();

    product = () => Response.json(detail({ videoUrl: 'https://video.example/x' }));
    open('/product/test-saree');
    expect((await screen.findByRole('link', { name: /Watch the video/ })).getAttribute('rel')).toContain('noopener');
    expect(document.querySelector('video, iframe')).toBeNull();
  });

  it('shows the 404 page for an unknown product and a retry on failure', async () => {
    product = () => Response.json({ error: { code: 'PRODUCT_NOT_FOUND' } }, { status: 404 });
    open('/product/nope');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
    cleanup();
    product = () => Response.json({}, { status: 400 });
    open('/product/test-saree');
    expect(await screen.findByText('This product could not be loaded')).toBeTruthy();
  });
});
