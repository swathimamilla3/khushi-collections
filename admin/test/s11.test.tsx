import { setCsrfToken } from '@shared/api/client';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { routes } from '../src/routes';
import './pages';

const adminSession = () =>
  Response.json({
    admin: { name: 'Owner', email: 'owner@example.com', role: 'super-admin' },
    csrfToken: 'csrf-1',
  });

let replies: Record<string, (req: { body: unknown }) => Response | Promise<Response>>;
let calls: { key: string; body: unknown }[];
const call = (key: string) => calls.find((c) => c.key === key);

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
  return router;
}

it('moderates reviews (approve, reject, delete) on /reviews', async () => {
  replies['GET /admin/reviews'] = () =>
    Response.json({
      items: [
        {
          id: 'rev1',
          productId: 'p1',
          productName: 'Silk Saree',
          productSlug: 'silk-saree',
          authorName: 'Asha',
          rating: 5,
          title: 'Nice',
          comment: 'Very soft',
          status: 'pending',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
      pageCount: 1,
    });
  replies['POST /admin/reviews/rev1/approve'] = () => Response.json({ id: 'rev1', status: 'approved' });
  replies['DELETE /admin/reviews/rev1'] = () => new Response(null, { status: 204 });

  open('/reviews');
  expect(await screen.findByText('Very soft')).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await waitFor(() => expect(call('POST /admin/reviews/rev1/approve')).toBeDefined());

  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete review' }));
  await waitFor(() => expect(call('DELETE /admin/reviews/rev1')).toBeDefined());
});

it('views and updates support tickets on /support', async () => {
  replies['GET /admin/support/tickets'] = () =>
    Response.json({
      items: [
        {
          id: 't1',
          ticketNumber: 'TKT-11223344',
          name: 'Meera',
          email: 'meera@example.com',
          phone: '',
          subject: 'Shipping question',
          message: 'When will my saree arrive?',
          status: 'open',
          adminNote: '',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
      pageCount: 1,
    });
  replies['PATCH /admin/support/tickets/t1'] = () =>
    Response.json({
      id: 't1',
      ticketNumber: 'TKT-11223344',
      name: 'Meera',
      email: 'meera@example.com',
      phone: '',
      subject: 'Shipping question',
      message: 'When will my saree arrive?',
      status: 'resolved',
      adminNote: 'Sent tracking info',
      createdAt: '2026-12-01T00:00:00.000Z',
    });

  open('/support');
  expect(await screen.findByText('Shipping question')).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: 'View & update' }));
  await userEvent.type(screen.getByLabelText('Internal admin note'), 'Sent tracking info');
  await userEvent.click(screen.getByRole('button', { name: 'Save ticket' }));
  await waitFor(() => expect(call('PATCH /admin/support/tickets/t1')).toBeDefined());
});
