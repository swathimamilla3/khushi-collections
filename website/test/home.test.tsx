import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Slide } from '../src/api/home';
import { HeroSlider } from '../src/home/HeroSlider';
import { routes } from '../src/routes';
import './pages';

const slide = (n: number, extra: Partial<Slide> = {}): Slide => ({
  tagline: '', headline: `Headline ${n}`, text: '', background: { url: `/bg${n}.svg`, alt: `Picture ${n}` }, floating: [], buttons: [], ...extra,
});
const product = (n: number) => ({
  id: n.toString(16).padStart(24, '0'), name: `Product ${n}`, slug: `product-${n}`, fabric: '', price: 49_900, mrp: 49_900,
  flags: [], rating: { average: 0, count: 0 }, image: null, inStock: true,
});
const row = (flag: string, title: string, extra = {}) => ({ flag, title, status: 'ok', items: [product(1)], ...extra });
const empty = { slides: [], prices: null, categories: null, rows: [], story: null, social: null, values: null, newsletter: null };
const full = {
  slides: [slide(1), slide(2)],
  prices: { title: 'Shop by Price', limits: [49_900, 999_900] },
  categories: { title: 'Premium Categories', status: 'ok', items: [{ name: 'Silk', slug: 'silk', image: '/silk.svg' }] },
  rows: [row('new-arrival', 'New Arrivals'), row('festive', 'Festive Collections')],
  story: { title: 'Our story', text: 'One\nTwo', image: null, steps: [{ title: 'First', text: '' }] },
  social: { title: 'Follow Us', entries: [{ image: { url: '/s.svg', alt: 'A post' }, href: 'https://social.example/p' }] },
  values: { title: 'Why', items: [{ title: 'Care', text: '' }] },
  newsletter: { title: 'Stay in Touch', text: '' },
};

let home: () => Response;

beforeEach(() => {
  home = () => Response.json(full);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(
    url.endsWith('/home') ? home()
    : url.endsWith('/categories') ? Response.json({ items: [] })
    : url.endsWith('/settings/public') ? Response.json({ searchHints: [], social: {} })
    : Response.json({ storeName: 'Test Store', currency: 'INR' }),
  )));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function open() {
  const router = createMemoryRouter(routes);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}
const main = () => within(screen.getByRole('main'));
const href = (name: string | RegExp) => main().getByRole('link', { name }).getAttribute('href');

describe('home page', () => {
  it('shows every section from one request, with one main heading', async () => {
    open();
    expect(screen.getByRole('status', { name: 'Loading home page' })).toBeTruthy();
    for (const title of ['Shop by Price', 'Headline 1', 'Premium Categories', 'New Arrivals', 'Festive Collections', 'Our story', 'Follow Us', 'Why']) {
      expect(await main().findByRole('heading', { name: title })).toBeTruthy();
    }
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => url as string);
    expect(urls.filter((url) => url.endsWith('/home'))).toHaveLength(1);
    expect(urls.filter((url) => url.includes('/products'))).toHaveLength(0);
  });

  it('links to the matching lists', async () => {
    open();
    await main().findByRole('heading', { name: 'Premium Categories' });
    await waitFor(() => expect(href('Up to ₹499')).toBe('/products?maxPrice=499'));
    expect(href('Up to ₹9,999')).toBe('/products?maxPrice=9999');
    expect(href('View All New Arrivals')).toBe('/products?flag=new-arrival');
    expect(href('View All Festive Collections')).toBe('/products?flag=festive');
    expect(href('View All Premium Categories')).toBe('/products');
    expect(href('Silk')).toBe('/products?category=silk');
    const post = main().getByRole('link', { name: /A post/ });
    expect(post.getAttribute('rel')).toContain('noopener');
    expect(document.querySelector('iframe, script[src]')).toBeNull();
  });

  it('has one email signup: its own section, and the footer form on other pages', async () => {
    const router = open();
    expect(await main().findByRole('heading', { name: 'Stay in Touch' })).toBeTruthy();
    const footer = within(screen.getByRole('contentinfo'));
    await waitFor(() => expect(footer.queryByRole('heading', { name: 'Newsletter' })).toBeNull());
    expect(screen.getAllByLabelText('Email address')).toHaveLength(1);
    await act(() => router.navigate('/faqs'));
    expect(await footer.findByRole('heading', { name: 'Newsletter' })).toBeTruthy();
    expect(screen.getAllByLabelText('Email address')).toHaveLength(1);
  });

  it('keeps the footer form when the home page has no newsletter section', async () => {
    home = () => Response.json({ ...full, newsletter: null });
    open();
    expect(await main().findByRole('heading', { name: 'Why' })).toBeTruthy();
    expect(within(screen.getByRole('contentinfo')).getByRole('heading', { name: 'Newsletter' })).toBeTruthy();
    expect(screen.getAllByLabelText('Email address')).toHaveLength(1);
  });

  it('puts the social links in the footer only, never fixed over the page', async () => {
    const before = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation((url, init) =>
      typeof url === 'string' && url.endsWith('/settings/public')
        ? Promise.resolve(Response.json({ searchHints: [], social: { instagram: 'https://example.com/i' } }))
        : before!(url, init),
    );
    open();
    const links = await screen.findAllByRole('link', { name: 'Instagram (opens in a new tab)' });
    expect(links).toHaveLength(1);
    const [link] = links;
    expect(link?.closest('footer')).toBeTruthy();
    expect(link?.closest('[class*="fixed"]')).toBeNull();
  });

  it('is tidy when there is nothing to show', async () => {
    home = () => Response.json({ ...empty, prices: full.prices });
    open();
    expect(await screen.findByText('Our collection is on its way')).toBeTruthy();
    expect(main().queryAllByRole('heading', { level: 2 }).map((h) => h.textContent)).not.toContain('Shop by Price');
    expect(main().getByRole('heading', { level: 1 }).closest('.sr-only')).toBeNull();
    expect(main().queryByRole('link')).toBeNull();
  });

  it('keeps the page when a row fails, and can try again', async () => {
    home = () => Response.json({ ...full, rows: [row('trending', 'Trending Now', { status: 'error', items: [] }), row('festive', 'Festive Collections')] });
    open();
    expect(await main().findByText('These products could not be loaded.')).toBeTruthy();
    expect(main().getByRole('link', { name: 'Product 1' })).toBeTruthy();
    home = () => Response.json(full);
    await userEvent.click(main().getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(main().queryByText('These products could not be loaded.')).toBeNull());
  });

  it('leaves out sections with an unexpected shape or unsafe link', async () => {
    home = () => Response.json({
      ...full, story: 'nonsense', rows: [{ flag: 1 }, row('festive', 'Festive Collections')],
      social: { title: 'Follow Us', entries: [{ image: { url: '/s.svg', alt: 'A post' }, href: 'javascript:alert(1)' }] },
    });
    open();
    expect(await main().findByRole('heading', { name: 'Festive Collections' })).toBeTruthy();
    expect(main().queryByText('Follow Us')).toBeNull();
    expect(main().queryByText('Our story')).toBeNull();
    expect(main().getByText('Why')).toBeTruthy();
  });

  it('keeps the page when a section cannot be drawn', async () => {
    home = () => Response.json({ ...full, prices: { title: 'Shop by Price', limits: [49_900] } });
    vi.spyOn(Intl, 'NumberFormat').mockImplementation(() => {
      throw new Error('broken');
    });
    open();
    expect(await main().findByRole('heading', { name: 'Why' })).toBeTruthy();
    expect(await main().findByRole('heading', { name: 'Headline 1' })).toBeTruthy();
  });

  it('shows an error with retry when the page fails', async () => {
    home = () => Response.json({}, { status: 400 });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    home = () => Response.json(full);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await main().findByText('Our story')).toBeTruthy();
  });

  it('loads the first hero picture early and the pictures below late', async () => {
    open();
    const first = await main().findByRole('img', { name: 'Picture 1' });
    expect([first.getAttribute('loading'), first.getAttribute('fetchpriority')]).toEqual(['eager', 'high']);
    expect(main().getByRole('img', { name: 'A post' }).getAttribute('loading')).toBe('lazy');
    expect(document.querySelector('img[src="/bg2.svg"]')).toBeNull();
  });
});

describe('hero slider', () => {
  const plain = (n: number) => slide(n, { background: null });
  const setup = (slides = [plain(1), plain(2), plain(3)]) => {
    vi.useFakeTimers();
    render(<MemoryRouter><HeroSlider slides={slides} /></MemoryRouter>);
    return screen.getByRole('region', { name: 'Highlights' });
  };
  const shown = () => {
    act(() => void vi.advanceTimersByTime(0));
    return screen.getAllByRole('group').findIndex((g) => !g.hasAttribute('inert')) + 1;
  };
  const wait = (ms = 6100) => { act(() => void vi.advanceTimersByTime(ms)); };
  const pointer = (type: string, el: Element, init: Record<string, unknown>) => {
    const event = new MouseEvent(type, { bubbles: true, ...init });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    Object.defineProperty(event, 'pointerType', { value: init.pointerType });
    fireEvent(el, event);
  };

  it('moves by itself and wraps', () => {
    setup();
    expect(shown()).toBe(1);
    for (const n of [2, 3, 1]) {
      wait();
      expect(shown()).toBe(n);
    }
  });

  it('pauses and plays with its button', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Pause slides' }));
    wait(60_000);
    expect(shown()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Play slides' }));
    wait();
    expect(shown()).toBe(2);
  });

  it('plays again at once when asked to, although the button keeps the focus', () => {
    setup();
    act(() => { screen.getByRole('button', { name: 'Pause slides' }).focus(); });
    fireEvent.click(screen.getByRole('button', { name: 'Pause slides' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play slides' }));
    wait();
    expect(shown()).toBe(2);
  });

  it('stops on focus and hover, and goes on afterwards', () => {
    const region = setup();
    const next = screen.getByRole('button', { name: 'Next slide' });
    act(() => { next.focus(); });
    wait(60_000);
    expect(shown()).toBe(1);
    act(() => { next.blur(); });
    pointer('pointerover', region, { pointerType: 'mouse' });
    wait(60_000);
    expect(shown()).toBe(1);
    pointer('pointerout', region, { pointerType: 'mouse', relatedTarget: document.body });
    wait();
    expect(shown()).toBe(2);
  });

  it('stops in a hidden tab', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    setup();
    wait(60_000);
    expect(shown()).toBe(1);
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    wait();
    expect(shown()).toBe(2);
  });

  it('never moves by itself with reduced motion', () => {
    const query = Object.assign(new EventTarget(), { matches: true, media: '', onchange: null, addListener: () => undefined, removeListener: () => undefined });
    vi.spyOn(window, 'matchMedia').mockReturnValue(query);
    setup();
    wait(60_000);
    expect(shown()).toBe(1);
    expect(screen.queryByRole('button', { name: /Pause|Play/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
    expect(shown()).toBe(2);
  });

  it('follows the arrow keys', () => {
    setup();
    const next = screen.getByRole('button', { name: 'Next slide' });
    fireEvent.keyDown(next, { key: 'ArrowLeft' });
    expect(shown()).toBe(3);
    fireEvent.keyDown(next, { key: 'ArrowRight' });
    expect(shown()).toBe(1);
    fireEvent.keyDown(next, { key: 'ArrowRight', altKey: true });
    expect(shown()).toBe(1);
  });

  it('follows swipes, but not vertical scrolling or small movements', () => {
    const region = setup();
    const swipe = (dx: number, dy = 0) => {
      pointer('pointerdown', region, { pointerType: 'touch', clientX: 200, clientY: 200 });
      pointer('pointerup', region, { pointerType: 'touch', clientX: 200 + dx, clientY: 200 + dy });
    };
    swipe(-100);
    expect(shown()).toBe(2);
    swipe(100);
    expect(shown()).toBe(1);
    swipe(-100, 200);
    swipe(-20);
    expect(shown()).toBe(1);
  });

  it('has no controls for one slide', () => {
    setup([slide(1)]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  const groups = () => screen.getAllByRole('group');
  const picture = (n: number) => document.querySelector(`img[src="/bg${n}.svg"]`);
  const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));

  it('keeps the old slide underneath until the new one covers it', () => {
    setup();
    expect(groups()[0]?.className).not.toContain('fade-over');
    next();
    expect(shown()).toBe(2);
    const [first, second, third] = groups();
    expect(first?.className).not.toContain('invisible');
    expect(first?.hasAttribute('inert')).toBe(true);
    expect(second?.className).toContain('fade-over');
    expect(third?.className).toContain('invisible');
    if (second) fireEvent.animationEnd(second);
    expect(groups()[0]?.className).toContain('invisible');
    expect(shown()).toBe(2);
  });

  it('shows a slide when its picture has loaded or failed', () => {
    setup([slide(1), slide(2), slide(3)]);
    expect(picture(2)).toBeNull();
    for (const [n, event] of [[2, fireEvent.load], [3, fireEvent.error]] as const) {
      next();
      expect(shown()).toBe(n - 1);
      const img = picture(n);
      if (img) event(img);
      expect(shown()).toBe(n);
    }
  });

  it('does not wait long for a slow picture', () => {
    setup([slide(1), slide(2)]);
    next();
    wait(1400);
    expect(shown()).toBe(1);
    wait(200);
    expect(shown()).toBe(2);
  });

  it('loads the next picture ahead, and only that one', () => {
    setup([slide(1), slide(2), slide(3)]);
    expect(picture(2)).toBeNull();
    wait(2600);
    expect(picture(2)).not.toBeNull();
    expect(picture(3)).toBeNull();
  });
});
