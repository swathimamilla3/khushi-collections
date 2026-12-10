import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { routes } from '../src/routes';
import './pages';

let replies: Record<string, (req: { body: unknown }) => Response | Promise<Response>>;
let calls: { key: string; body: unknown }[];

const call = (key: string) => calls.find((c) => c.key === key);

beforeEach(() => {
  calls = [];
  replies = {
    'GET /config/public': () =>
      Response.json({ storeName: 'Test Store', currency: 'INR', signIn: { provider: 'code', firebase: null } }),
    'GET /auth/session': () => Response.json({ customer: null, csrfToken: null }),
    'GET /categories': () => Response.json({ items: [] }),
    'GET /settings/public': () =>
      Response.json({
        tagline: 'Tagline',
        description: '',
        searchHints: [],
        contact: { email: '', phone: '', address: '' },
        social: {},
      }),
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
  return router;
}

it('renders about, policy placeholder notice, blogs, and FAQs', async () => {
  replies['GET /content/about'] = () =>
    Response.json({
      heroTitle: 'About Us',
      heroSubtitle: 'Sub',
      heritageTitle: 'Craft',
      heritageBodyHtml: '<p>Handloom</p>',
      artisanTitle: '',
      artisanBodyHtml: '',
      storyTitle: '',
      storyBodyHtml: '',
      footerNote: '',
      isPlaceholder: true,
    });
  replies['GET /content/pages/shipping'] = () =>
    Response.json({ slug: 'shipping', title: 'Shipping Policy', bodyHtml: '<p>Placeholder</p>', isPlaceholder: true });
  replies['GET /content/faqs'] = () =>
    Response.json({
      categories: ['Orders', 'Care'],
      items: [{ id: '1', category: 'Orders', question: 'How fast?', answerHtml: '<p>3 days</p>' }],
    });
  replies['GET /content/blogs'] = () =>
    Response.json({
      items: [
        {
          id: 'b1',
          title: 'Silk Guide',
          slug: 'silk-guide',
          excerpt: 'Learn about silk',
          author: 'Team',
          tags: ['silk'],
          coverImage: null,
          publishedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      page: 1,
      pageSize: 12,
      total: 1,
      pageCount: 1,
    });

  open('/about');
  expect(await screen.findByRole('heading', { name: 'About Us' })).toBeTruthy();

  open('/shipping');
  expect(await screen.findByText(/Placeholder policy text/i)).toBeTruthy();

  open('/faqs');
  expect(await screen.findByText('How fast?')).toBeTruthy();

  open('/blogs');
  expect(await screen.findByRole('link', { name: 'Silk Guide' })).toBeTruthy();
});

it('shows what the owner set: contact details, logos and favicon', async () => {
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = '/favicon.png';
  document.head.append(icon);
  replies['GET /settings/public'] = () =>
    Response.json({
      tagline: '', description: '', searchHints: [], social: {}, logo: '/a.webp', footerLogo: '/b.webp', favicon: '/c.webp',
      contact: { email: 'hello@example.com', phone: '+91 1800 000', address: 'Street\nCity' },
    });
  open('/contact');
  const main = within(screen.getByRole('main'));
  expect((await main.findByRole('link', { name: 'hello@example.com' })).getAttribute('href')).toBe('mailto:hello@example.com');
  expect(main.getByRole('link', { name: '+91 1800 000' }).getAttribute('href')).toBe('tel:+911800000');
  expect(main.getByText(/Street/)).toBeTruthy();
  expect(document.querySelector('header img')?.getAttribute('src')).toBe('/a.webp');
  expect(document.querySelector('footer img')?.getAttribute('src')).toBe('/b.webp');
  expect(icon.getAttribute('href')).toBe('/c.webp');
  icon.remove();
});

it('shows fallback contact details and its own logo when the owner set none', async () => {
  open('/contact');
  expect(await screen.findByText('Tagline')).toBeTruthy();
  expect(within(screen.getByRole('main')).getByText('Phone')).toBeTruthy();
  expect(document.querySelector('header img')?.getAttribute('src')).toBe('/images/brand-logo.webp');
});

it('validates and submits contact form with honeypot empty', async () => {
  replies['POST /support/tickets'] = () =>
    Response.json({ ticketNumber: 'TKT-1234ABCD', message: 'Thank you.' }, { status: 201 });

  open('/contact');
  const main = within(screen.getByRole('main'));
  await userEvent.click(await main.findByRole('button', { name: 'Send message' }));
  expect(main.getByText('Enter your name.')).toBeTruthy();
  expect(main.getByText('Enter a valid email address.')).toBeTruthy();
  expect(main.getByText('Enter a subject.')).toBeTruthy();
  expect(main.getByText('Enter a message of at least 5 characters.')).toBeTruthy();
  expect(document.activeElement).toBe(main.getByLabelText('Your name'));

  await userEvent.type(main.getByLabelText('Your name'), 'Asha');
  await userEvent.type(main.getByLabelText('Email address'), 'asha@example.com');
  await userEvent.type(main.getByLabelText('Subject'), 'Sizing');
  await userEvent.type(main.getByLabelText('Message'), 'Please share blouse measurements.');
  await userEvent.click(main.getByRole('button', { name: 'Send message' }));

  expect(await main.findByText(/TKT-1234ABCD/)).toBeTruthy();
  expect(call('POST /support/tickets')?.body).toMatchObject({ name: 'Asha', website: '' });
});

it('requires a POST button click to unsubscribe from newsletter', async () => {
  replies['POST /newsletter/unsubscribe'] = () =>
    Response.json({ message: 'You have been unsubscribed.' });

  open('/newsletter/unsubscribe#token=abc');
  expect(await screen.findByRole('button', { name: 'Confirm unsubscribe' })).toBeTruthy();
  expect(call('POST /newsletter/unsubscribe')).toBeUndefined();

  await userEvent.click(screen.getByRole('button', { name: 'Confirm unsubscribe' }));
  expect(await screen.findByText('You have been unsubscribed.')).toBeTruthy();
  expect(call('POST /newsletter/unsubscribe')?.body).toEqual({ token: 'abc' });
});

it('shows product reviews and lets a verified buyer submit a review', async () => {
  replies['GET /auth/session'] = () =>
    Response.json({
      customer: { phone: '+919876543210', name: 'Asha', email: '', age: null, gender: null, hasPhoto: false },
      csrfToken: 'csrf-1',
    });
  replies['GET /products/silk-saree'] = () =>
    Response.json({
      id: 'p1',
      name: 'Silk Saree',
      slug: 'silk-saree',
      sku: 'SS-1',
      brand: 'Brand',
      description: '',
      categories: [],
      fabric: 'Silk',
      zariType: '',
      sareeLength: '',
      blouseLength: '',
      hasBlousePiece: false,
      images: [],
      videoUrl: null,
      price: 100_000,
      mrp: 120_000,
      flags: [],
      addOns: [],
      seo: { title: '', description: '' },
      rating: { average: 4.5, count: 1 },
      variants: [{ id: 'v1', colour: null, size: '', sku: 'SS-1-V', price: 100_000, mrp: 120_000, stock: 5, image: null }],
    });
  replies['GET /products/silk-saree/reviews'] = () =>
    Response.json({
      rating: { average: 4.5, count: 1 },
      canReview: true,
      hasPurchased: true,
      myReview: null,
      items: [{ id: 'r1', authorName: 'Meera', rating: 5, title: 'Lovely', comment: 'Great weave', createdAt: '2026-12-01T00:00:00.000Z' }],
      page: 1,
      pageSize: 10,
      total: 1,
      pageCount: 1,
    });
  replies['POST /products/silk-saree/reviews'] = () =>
    Response.json({ id: 'r2', status: 'pending' }, { status: 201 });

  open('/product/silk-saree');
  expect(await screen.findByText('Great weave')).toBeTruthy();
  await userEvent.type(screen.getByLabelText('Your review'), 'Very comfortable drape.');
  await userEvent.click(screen.getByRole('button', { name: 'Submit review' }));
  await waitFor(() => expect(call('POST /products/silk-saree/reviews')).toBeDefined());
});
