import { setCsrfToken } from '@shared/api/client';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { routes } from '../src/routes';
import './pages';

const adminSession = () =>
  Response.json({
    admin: { name: 'Owner', email: 'owner@test.local', role: 'super-admin' },
    csrfToken: 'csrf-1',
  });

let replies: Record<string, (req: { body: unknown }) => Response | Promise<Response>>;
let calls: { key: string; body: unknown }[];

beforeEach(() => {
  setCsrfToken(null);
  calls = [];
  replies = {
    'GET /config/public': () => Response.json({ storeName: 'Test Store', currency: 'INR' }),
    'GET /admin/auth/session': adminSession,
  };

  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      const stripped = url.replace('/api/v1', '');
      const key = `${init.method ?? 'GET'} ${stripped}`;
      const baseKey = `${init.method ?? 'GET'} ${stripped.split('?')[0]}`;
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ key, body });
      const handler = replies[key] ?? replies[baseKey] ?? (() => Response.json({}, { status: 404 }));
      return Promise.resolve(handler({ body }));
    }),
  );
});

function open(path: string) {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const sampleHome = {
  sections: {
    hero: {
      enabled: true,
      slides: [
        {
          enabled: true,
          tagline: 'Heritage Atelier',
          headline: 'Woven in Silk',
          text: 'Artisan weaves.',
          background: null,
          floating: [],
          buttons: [{ label: 'Explore', href: '/products' }],
        },
      ],
    },
    prices: { enabled: true, title: 'Shop by Price', limits: [49900] },
    categories: { enabled: true, title: 'Shop by Category', promoText: '', offerLabel: '', offerHref: null },
    'new-arrival': { enabled: true, title: 'New Arrivals' },
    'weekend-sale': { enabled: true, title: 'Weekend Sale' },
    regular: { enabled: true, title: 'Regular Collections' },
    trending: { enabled: true, title: 'Trending Now' },
    bestseller: { enabled: true, title: 'Favourites' },
    festive: { enabled: true, title: 'Festive Collections' },
    story: { enabled: true, title: 'Our Story', text: 'Handwoven.', image: null, steps: [] },
    social: { enabled: true, title: 'Social', entries: [] },
    values: { enabled: true, title: 'Values', items: [{ title: 'Fair Pay', text: 'Direct.' }] },
    newsletter: { enabled: true, title: 'Stay in Touch', text: 'Join us.' },
  },
  revision: 2,
};

it('edits the social feed, product rows, prices, story steps and second buttons', async () => {
  const image = { url: '/a.webp', alt: 'One', publicId: 'p1' };
  const start = structuredClone(sampleHome);
  Object.assign(start.sections.social, { entries: [{ image, href: '/about' }, { image: { ...image, url: '/b.webp', alt: 'Two' }, href: '/faqs' }] });
  let sent: Record<string, Record<string, unknown>> = {};
  replies['GET /admin/content/home'] = () => Response.json(start);
  replies['PUT /admin/content/home'] = ({ body }) => {
    sent = body as typeof sent;
    return Response.json({ ...(body as object), sections: { ...start.sections, ...(body as object) }, revision: 9 });
  };
  open('/content/home');
  fireEvent.click(await screen.findByRole('button', { name: 'Move down picture 1' }));
  fireEvent.change(screen.getByLabelText('Link of picture 1'), { target: { value: 'https://example.com/post' } });
  fireEvent.change(screen.getByLabelText('Trending: title'), { target: { value: 'Loved now' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Price' }));
  fireEvent.change(screen.getByLabelText(`Up to, in rupees (${start.sections.prices.limits.length + 1})`), { target: { value: '250' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Step' }));
  fireEvent.change(screen.getByLabelText(/Step .* title/), { target: { value: 'Choose' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Home Page' }));
  await screen.findByText('Home page saved and published to the storefront.');
  expect(sent.social?.entries).toEqual([
    { image: { ...image, url: '/b.webp', alt: 'Two' }, href: 'https://example.com/post' }, { image, href: '/about' },
  ]);
  expect(sent.trending).toMatchObject({ title: 'Loved now' });
  expect((sent.prices?.limits as number[]).at(-1)).toBe(25_000);
  expect(sent.story?.steps).toEqual([{ title: 'Choose', text: '' }]);
});

it('edits Home page and handles 409 conflict banner', async () => {
  const user = userEvent.setup();
  replies['GET /admin/content/home'] = () => Response.json(sampleHome);
  replies['PUT /admin/content/home'] = () =>
    Response.json(
      { error: { code: 'CONFLICT', message: 'Home page content was changed by someone else. Reload and try again.' } },
      { status: 409 },
    );

  open('/content/home');
  const headlineInput = await screen.findByDisplayValue('Woven in Silk');
  await user.clear(headlineInput);
  await user.type(headlineInput, 'Updated Royal Silk');
  await user.click(screen.getByRole('button', { name: 'Save Home Page' }));

  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('changed by someone else');
  expect(screen.getByRole('button', { name: 'Reload latest' })).toBeTruthy();
});

it('edits About Us page and saves', async () => {
  const user = userEvent.setup();
  const about = {
    heroTitle: 'About Heritage',
    heroSubtitle: 'Subtitle',
    heritageTitle: 'Craft',
    heritageBodyHtml: '<p>Loom</p>',
    artisanTitle: 'Artisans',
    artisanBodyHtml: '<p>Weavers</p>',
    storyTitle: 'Promise',
    storyBodyHtml: '<p>Quality</p>',
    footerNote: 'Visit us',
    isPlaceholder: false,
    revision: 1,
  };
  replies['GET /admin/content/about'] = () => Response.json(about);
  replies['PUT /admin/content/about'] = ({ body }) =>
    Response.json({ ...(body as Record<string, unknown>), revision: 2 });

  open('/content/about');
  const titleInput = await screen.findByDisplayValue('About Heritage');
  await user.clear(titleInput);
  await user.type(titleInput, 'House of Weaves');
  await user.click(screen.getByRole('button', { name: 'Save About Us' }));

  expect(await screen.findByText(/About Us page saved/)).toBeTruthy();
});

it('manages policy pages', async () => {
  const user = userEvent.setup();

  replies['GET /admin/content/pages'] = () =>
    Response.json({
      items: [
        {
          slug: 'shipping',
          title: 'Shipping Policy',
          bodyHtml: '<p>Ships fast</p>',
          isPlaceholder: false,
          revision: 1,
          updatedAt: null,
        },
        {
          slug: 'returns',
          title: 'Returns & Exchanges',
          bodyHtml: '<p>7 days</p>',
          isPlaceholder: true,
          revision: 0,
          updatedAt: null,
        },
      ],
    });
  replies['PUT /admin/content/pages/returns'] = ({ body }) =>
    Response.json({
      slug: 'returns',
      ...(body as Record<string, unknown>),
      revision: 1,
      updatedAt: null,
    });

  open('/content/pages');
  await screen.findByDisplayValue('Shipping Policy');
  await user.click(screen.getByRole('button', { name: /Returns & Exchanges/ }));
  const pageTitle = await screen.findByDisplayValue('Returns & Exchanges');
  await user.clear(pageTitle);
  await user.type(pageTitle, 'Returns Policy');
  await user.click(screen.getByRole('button', { name: 'Save Page' }));
  expect(await screen.findByText(/Saved "Returns Policy"/)).toBeTruthy();
});

it('adds blog posts', async () => {
  const user = userEvent.setup();
  replies['GET /admin/content/blogs'] = () =>
    Response.json({ items: [], page: 1, pageSize: 20, total: 0, pageCount: 0 });
  replies['POST /admin/content/blogs'] = ({ body }) =>
    Response.json(
      {
        id: 'blog-1',
        slug: 'silk-story',
        publishedAt: null,
        revision: 1,
        updatedAt: null,
        ...(body as Record<string, unknown>),
      },
      { status: 201 },
    );

  open('/content/blogs');
  await user.click(await screen.findByRole('button', { name: 'New Post' }));
  await user.type(screen.getByLabelText('Title'), 'Silk Story');
  await user.type(screen.getByLabelText('Body'), '<p>Loom craft</p>');
  await user.click(screen.getByRole('button', { name: 'Save Post' }));
  await waitFor(() => expect(calls.some((c) => c.key === 'POST /admin/content/blogs')).toBe(true));
});

it('adds FAQs', async () => {
  const user = userEvent.setup();
  replies['GET /admin/content/faqs'] = () => Response.json({ categories: ['Care'], items: [] });
  replies['POST /admin/content/faqs'] = ({ body }) =>
    Response.json(
      { id: 'faq-1', revision: 1, updatedAt: null, ...(body as Record<string, unknown>) },
      { status: 201 },
    );

  open('/content/faqs');
  await user.click(await screen.findByRole('button', { name: 'New FAQ' }));
  await user.type(screen.getByLabelText('Question'), 'How to wash?');
  await user.type(screen.getByLabelText('Answer'), '<p>Dry clean</p>');
  await user.click(screen.getByRole('button', { name: 'Save FAQ' }));
  await waitFor(() => expect(calls.some((c) => c.key === 'POST /admin/content/faqs')).toBe(true));
});

it('lists subscribers and offers their export', async () => {
  replies['GET /admin/newsletter?'] = () =>
    Response.json({
      items: [
        {
          id: 'sub-1',
          email: 'patron@test.local',
          status: 'subscribed',
          subscribedAt: '2026-12-01T00:00:00.000Z',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      page: 1,
      pageSize: 25,
      total: 1,
      pageCount: 1,
    });

  open('/newsletter');
  expect(await screen.findByText('patron@test.local')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeTruthy();
});
