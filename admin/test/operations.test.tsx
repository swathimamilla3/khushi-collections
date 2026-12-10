import { QueryClientProvider } from '@tanstack/react-query';
import { setCsrfToken } from '@shared/api/client';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/routes';
import './pages';

const NUMBER = 'AAAA-1111-BBBB';
const payment = (extra = {}) => ({
  id: 'pay_1', amount: 105_000, amountRefunded: 5_000, currency: 'INR', status: 'captured', refundDue: null, isCharge: true, refund: null, ...extra,
});
const order = (extra = {}) => ({
  number: NUMBER, version: '2.0', createdAt: '2026-12-02T19:00:00Z', placedAt: '2026-12-02T19:00:00Z', status: 'new', paymentStatus: 'paid',
  lines: [{ name: 'Red saree', sku: 'R', colour: 'Red', size: 'M', price: 50_000, addOns: [{ label: 'Fall & Pico', fee: 5_000 }], quantity: 2, lineTotal: 110_000 }],
  summary: { subtotal: 110_000, discount: 10_000, tax: null, shipping: 5_000, total: 105_000 }, currency: 'INR', coupon: 'ONE',
  fulfilment: { type: 'delivery', name: 'Standard', time: '5 days' },
  address: { recipient: 'Ravi', phone: '+919876500000', address: '1 Road', city: 'Hyderabad', state: 'Telangana', pin: '500001' },
  contact: { name: 'Asha', phone: '+919876543210', email: 'a@example.com' }, tracking: '',
  history: [{ at: '2026-12-02T19:00:00Z', status: 'new', payment: 'paid', by: null }], next: ['packed', 'cancelled'], payments: [payment()], ...extra,
});
const row = {
  number: NUMBER, customer: 'Asha', phone: '+919876543210', placedAt: '2026-12-02T19:00:00Z', total: 105_000, paid: 100_000, currency: 'INR',
  paymentStatus: 'paid', status: 'new',
};
const page = (items: object[], extra = {}) => ({ items, total: items.length, page: 1, pageCount: 1, ...extra });
const dashboard = (extra = {}) => ({
  from: '2026-12-01', to: '2026-12-02', currency: 'INR', volume: 200_050, refunded: 250_000, revenue: -49_950, orders: 2, pieces: 3, products: 60,
  totalProducts: 65, soldToday: 100_000, soldTodayPieces: 2, soldTodayOrders: 1, customers: 25_000,
  newCustomers: 4, days: [{ day: '2026-12-01', orders: 2, revenue: 200_050 }, { day: '2026-12-02', orders: 0, revenue: -250_000 }],
  topProducts: [{ name: 'Red saree', pieces: 3, amount: 200_050 }], recentOrders: [row], refundsDue: { count: 2, amount: 30_000 }, ...extra,
});

type Body = Record<string, unknown>;
let replies: Record<string, (body: Body) => Response | Promise<Response>>;
let calls: { key: string; body: Body }[];
const called = (key: string) => calls.filter((c) => c.key === key);
const ok = (body: unknown) => () => Response.json(body);
const refuse = (status: number, code: string, message = code) => () => Response.json({ error: { code, message } }, { status });
const signedIn = (role: string) => ok({ admin: { name: 'Owner', email: 'o@example.com', role }, csrfToken: 'csrf' });

beforeEach(() => {
  setCsrfToken(null);
  calls = [];
  replies = {
    'GET /config/public': ok({ storeName: 'Test Store', currency: 'INR' }),
    'GET /admin/auth/session': signedIn('super-admin'),
    'GET /admin/dashboard?': ok(dashboard()),
    'GET /admin/orders?': ok(page([row])),
    [`GET /admin/orders/${NUMBER}`]: ok(order()),
  };
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    calls.push({ key, body: typeof init.body === 'string' ? (JSON.parse(init.body) as Body) : {} });
    return Promise.resolve((replies[key] ?? refuse(404, 'NOT_FOUND'))(calls.at(-1)?.body ?? {}));
  }));
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}
const button = (name: string) => screen.findByRole('button', { name });
const click = async (name: string) => userEvent.click(await button(name));

describe('dashboard', () => {
  it('shows numbers, charts with tables, and money to return', async () => {
    open('/');
    expect(await screen.findByText('-₹499.50')).toBeTruthy();
    expect(screen.getByText('3 pieces in these days')).toBeTruthy();
    expect(screen.getByText('25,000')).toBeTruthy();
    const revenue = screen.getByRole('table', { name: 'Revenue', hidden: true });
    expect(within(revenue).getAllByRole('row', { hidden: true }).slice(1).map((r) => r.textContent)).toEqual(['1 Dec₹2,000.50', '2 Dec-₹2,500']);
    expect(screen.getByText(/in 2 payments/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Refunds due' }).getAttribute('href')).toBe('/transactions?due=yes');
  });

  it('asks for the chosen days, and has empty and error states', async () => {
    replies['GET /admin/dashboard?from=2026-11-01&to=2026-11-02'] = ok(dashboard({ topProducts: [], recentOrders: [], refundsDue: { count: 0, amount: 0 }, days: [{ day: '2026-11-01', orders: 0, revenue: 0 }] }));
    const router = open('/?from=2026-11-01&to=2026-11-02');
    expect(await screen.findByText('No sales')).toBeTruthy();
    expect(screen.getByText('No orders yet')).toBeTruthy();
    expect(screen.queryByText(/Money to return/)).toBeNull();
    await act(() => router.navigate('/?from=2026-11-03&to=2026-11-01'));
    expect(await screen.findByText('This could not be loaded')).toBeTruthy();
    expect(screen.queryByText('No sales')).toBeNull();
  });

  it('staff see that money is due but no way to the transactions', async () => {
    replies['GET /admin/auth/session'] = signedIn('staff');
    open('/');
    expect(await screen.findByText('A super-admin can return it.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Refunds due' })).toBeNull();
  });
});

describe('lists', () => {
  it('orders: columns in India time, filters in the address, paging keeps them', async () => {
    replies['GET /admin/orders?q=Asha+Rao&status=packed'] = ok(page([row], { total: 45, pageCount: 3 }));
    const router = open('/orders');
    const table = await screen.findByRole('table', { name: 'Orders' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['#', 'Order', 'Customer', 'Phone', 'Date', 'Total', 'Paid', 'Payment', 'Method', 'Status']);
    expect(within(table).getByText(/3 Dec 2026, 12:30/)).toBeTruthy();
    expect(within(table).getByText('₹1,050')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Order number, phone or name'), ' Asha Rao ');
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'packed');
    await click('Show');
    expect(await screen.findByText('45 entries')).toBeTruthy();
    expect(router.state.location.search).toBe('?q=Asha+Rao&status=packed');
    expect(screen.getByRole('link', { name: 'Page 2' }).getAttribute('href')).toBe('/orders?q=Asha+Rao&status=packed&page=2');
    await userEvent.click(screen.getByRole('link', { name: 'Clear' }));
    expect(await screen.findByText('1 entry')).toBeTruthy();
    expect((screen.getByLabelText<HTMLInputElement>('Order number, phone or name')).value).toBe('');
  });

  it('Rapido orders ask for their own kind', async () => {
    replies['GET /admin/orders?type=rapido'] = ok(page([]));
    open('/rapido-orders');
    expect(await screen.findByText('No orders')).toBeTruthy();
    expect(called('GET /admin/orders?')).toEqual([]);
  });

  it('a failure is shown and can be tried again', async () => {
    replies['GET /admin/orders?'] = refuse(400, 'BAD');
    open('/orders');
    expect(await screen.findByText('This could not be loaded')).toBeTruthy();
    replies['GET /admin/orders?'] = ok(page([row]));
    await click('Try again');
    expect(await screen.findByText(NUMBER)).toBeTruthy();
  });

  it('an ended session goes to sign-in', async () => {
    replies['GET /admin/orders?'] = () => {
      replies['GET /admin/auth/session'] = ok({ admin: null, csrfToken: null });
      return refuse(401, 'SIGNED_OUT')();
    };
    const router = open('/orders');
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
  });

  it('missed bookings, transactions and the audit log', async () => {
    replies['GET /admin/missed-bookings?'] = ok(page([{
      number: NUMBER, customer: '', phone: '', createdAt: '2026-12-02T19:00:00Z', total: 5, currency: 'INR', quantity: 2, state: 'expired', paymentFailed: true,
      lines: [{ name: 'Red saree', quantity: 2 }],
    }]));
    replies['GET /admin/transactions?'] = ok(page([{ ...payment({ refundDue: 'second' }), order: null, createdAt: '2026-12-02T19:00:00Z' }]));
    replies['GET /admin/audit-log?'] = ok(page([{
      id: 'e1', at: '2026-12-02T19:00:00Z', admin: 'Owner', action: 'order.status', target: NUMBER, details: [{ name: 'from', value: 'new' }, { name: 'to', value: 'packed' }],
    }]));
    const router = open('/missed-bookings');
    const missed = within(await screen.findByRole('table', { name: 'Missed Bookings' }));
    expect(missed.getByText('2 × Red saree')).toBeTruthy();
    expect(missed.getByText('Payment failed')).toBeTruthy();
    await act(() => router.navigate('/transactions'));
    expect(await screen.findByText('Due: Second payment')).toBeTruthy();
    await act(() => router.navigate('/audit-log'));
    expect(await screen.findByText('from: new, to: packed')).toBeTruthy();
  });

  it.each(['/transactions', '/audit-log', '/customers/administrators'])('%s is not for staff, and nothing is asked for', async (path) => {
    replies['GET /admin/auth/session'] = signedIn('staff');
    open(path);
    expect(await screen.findByText('For super-admins')).toBeTruthy();
    expect(calls.map((c) => c.key).sort()).toEqual(['GET /admin/auth/session', 'GET /config/public']);
  });

  it('exports what the list shows, once, and says when it fails', async () => {
    const path = 'GET /admin/exports/orders?status=packed';
    replies['GET /admin/orders?status=packed'] = ok(page([row]));
    let finish: (r: Response) => void = () => undefined;
    replies[path] = () => new Promise((resolve) => (finish = resolve));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    open('/orders?status=packed');
    const exportButton = await button('Export CSV');
    act(() => {
      exportButton.click();
      exportButton.click();
    });
    await act(async () => {
      finish(new Response('x'));
      await Promise.resolve();
    });
    await waitFor(() => expect(clicked).toHaveBeenCalledTimes(1));
    expect(called(path)).toHaveLength(1);
    replies[path] = refuse(429, 'RATE_LIMITED');
    await userEvent.click(exportButton);
    expect(await screen.findByText('Too many exports. Please try again later.')).toBeTruthy();
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('staff have no export', async () => {
    replies['GET /admin/auth/session'] = signedIn('staff');
    open('/orders');
    await screen.findByText(NUMBER);
    expect(screen.queryByRole('button', { name: 'Export CSV' })).toBeNull();
  });
});

describe('one order', () => {
  const STATUS = `PUT /admin/orders/${NUMBER}/status`;

  it('moves on with the version that was shown', async () => {
    replies[STATUS] = ok(order({ status: 'packed', version: '3.1', next: ['shipped', 'cancelled'] }));
    open(`/orders/${NUMBER}`);
    const step = await button('Order Packed');
    replies[`GET /admin/orders/${NUMBER}`] = replies[STATUS];
    act(() => {
      step.click();
      step.click();
    });
    expect(await button('Shipped')).toBeTruthy();
    expect(called(STATUS).map((c) => c.body)).toEqual([{ status: 'packed', version: '2.0' }]);
  });

  it('shows what another administrator did instead of overwriting it', async () => {
    replies[STATUS] = refuse(409, 'ORDER_CHANGED', 'This order changed meanwhile. Please check it and try again');
    open(`/orders/${NUMBER}`);
    await button('Order Packed');
    replies[`GET /admin/orders/${NUMBER}`] = ok(order({ status: 'cancelled', paymentStatus: 'refund-pending', version: '3.1', next: [] }));
    await click('Order Packed');
    expect(await screen.findByText(/changed meanwhile/)).toBeTruthy();
    expect(await screen.findByText('This order is finished.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Order Packed' })).toBeNull();
  });

  it('cancels after a question, as the order was when asked', async () => {
    replies[STATUS] = ok(order({ status: 'cancelled', next: [] }));
    open(`/orders/${NUMBER}`);
    await click('Cancel order');
    const dialog = within(await screen.findByRole('dialog', { name: 'Cancel order' }));
    expect(dialog.getByText(NUMBER)).toBeTruthy();
    expect(called(STATUS)).toEqual([]);
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel order' }));
    await waitFor(() => expect(called(STATUS).map((c) => c.body)).toEqual([{ status: 'cancelled', version: '2.0' }]));
  });

  it('a tracking number typed before another change is refused, not saved over it', async () => {
    replies[STATUS] = refuse(409, 'ORDER_CHANGED', 'This order changed meanwhile. Please check it and try again');
    open(`/orders/${NUMBER}`);
    await userEvent.type(await screen.findByLabelText('Tracking number'), 'MINE');
    replies[`GET /admin/orders/${NUMBER}`] = ok(order({ tracking: 'THEIRS', version: '2.1' }));
    await click('Save');
    expect(called(STATUS)[0]?.body).toEqual({ status: 'new', tracking: 'MINE', version: '2.0' });
    expect(await screen.findByText(/changed meanwhile/)).toBeTruthy();
    expect(await screen.findByDisplayValue('THEIRS')).toBeTruthy();
  });

  it('without its money it says why only cancelling is left', async () => {
    replies[`GET /admin/orders/${NUMBER}`] = ok(order({ paymentStatus: 'refunded', next: ['cancelled'] }));
    open(`/orders/${NUMBER}`);
    expect(await screen.findByText(/it can only be cancelled/)).toBeTruthy();
  });

  it('an unpaid checkout and an unknown order', async () => {
    replies[`GET /admin/orders/${NUMBER}`] = ok(order({ placedAt: null, status: null, paymentStatus: 'failed', next: [], payments: [] }));
    const router = open(`/orders/${NUMBER}`);
    expect(await screen.findByText(/nothing to send/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Invoice' })).toBeNull();
    await act(() => router.navigate('/orders/XXXX'));
    expect(await screen.findByText('Order not found')).toBeTruthy();
  });

  it('invoice', async () => {
    open(`/orders/${NUMBER}/invoice`);
    expect(await screen.findByRole('heading', { name: 'Invoice' })).toBeTruthy();
    expect(screen.getByText(/Ravi/).textContent).toContain('Hyderabad, Telangana, 500001');
    expect(screen.getByRole('cell', { name: '₹550' })).toBeTruthy();
    expect(screen.getByText('-₹100')).toBeTruthy();
  });
});

describe('refunds', () => {
  const REFUND = 'POST /admin/payments/pay_1/refund';
  const confirm = async () => {
    await click('Refund');
    const dialog = within(await screen.findByRole('dialog', { name: 'Refund' }));
    return { dialog, button: dialog.getByRole('button', { name: 'Refund ₹1,000' }) };
  };

  it('names amount and order, and is sent once with what was seen', async () => {
    replies[REFUND] = ok({ amount: 100_000, status: 'processed', attempt: 1, error: null });
    open(`/orders/${NUMBER}`);
    const { dialog, button: yes } = await confirm();
    expect(dialog.getByText(NUMBER)).toBeTruthy();
    expect(dialog.getByText('₹1,000')).toBeTruthy();
    act(() => {
      yes.click();
      yes.click();
    });
    expect(await screen.findByText('Refund done: ₹1,000')).toBeTruthy();
    expect(called(REFUND).map((c) => c.body)).toEqual([{ amount: 100_000, attempt: 0 }]);
  });

  it('after a lost answer the page shows what the server knows', async () => {
    replies[REFUND] = () => Promise.reject(new TypeError('network'));
    open(`/orders/${NUMBER}`);
    const { button: yes } = await confirm();
    replies[`GET /admin/orders/${NUMBER}`] = ok(order({ paymentStatus: 'refunded', next: ['cancelled'], payments: [payment({ status: 'refunded', amountRefunded: 105_000 })] }));
    await userEvent.click(yes);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Refund' })).toBeNull());
    expect(called(REFUND)).toHaveLength(1);
  });

  it('a lost answer that did not arrive can be repeated, as the same try', async () => {
    replies[REFUND] = () => Promise.reject(new TypeError('network'));
    open(`/orders/${NUMBER}`);
    const { dialog, button: yes } = await confirm();
    await userEvent.click(yes);
    expect(await dialog.findByText(/never made twice/)).toBeTruthy();
    replies[REFUND] = ok({ amount: 100_000, status: 'pending', attempt: 1, error: null });
    await userEvent.click(yes);
    await waitFor(() => expect(called(REFUND)).toHaveLength(2));
    expect(called(REFUND)[1]?.body).toEqual(called(REFUND)[0]?.body);
  });

  it('a failed one can be tried again, one on its way cannot', async () => {
    const failed = { amount: 100_000, status: 'failed', attempt: 2, error: 'NO_BALANCE' };
    replies[`GET /admin/orders/${NUMBER}`] = ok(order({ payments: [payment({ refund: failed }), payment({ id: 'pay_2', refund: { ...failed, status: 'pending' } })] }));
    replies[REFUND] = ok({ ...failed, attempt: 3 });
    open(`/orders/${NUMBER}`);
    await click('Try the refund again');
    expect(screen.queryByRole('button', { name: 'Refund' })).toBeNull();
    await click('Refund ₹1,000');
    expect(await screen.findByText('The payment provider refused the refund.')).toBeTruthy();
    expect(called(REFUND)[0]?.body).toEqual({ amount: 100_000, attempt: 2 });
  });

  it('are not offered to staff', async () => {
    replies['GET /admin/auth/session'] = signedIn('staff');
    open(`/orders/${NUMBER}`);
    await button('Order Packed');
    expect(screen.queryByRole('button', { name: 'Refund' })).toBeNull();
  });
});

describe('people', () => {
  const asha = { id: 'c1', name: 'Asha', phone: '+919876543210', blocked: false, joined: '2026-12-02T19:00:00Z', orders: 3 };

  it('blocks a customer after a question', async () => {
    replies['GET /admin/customers?'] = ok(page([asha]));
    replies['PUT /admin/customers/c1/blocked'] = () => new Response(null, { status: 204 });
    open('/customers');
    await click('Block');
    const dialog = within(await screen.findByRole('dialog', { name: 'Block customer' }));
    replies['GET /admin/customers?'] = ok(page([{ ...asha, blocked: true }]));
    await userEvent.click(dialog.getByRole('button', { name: 'Block' }));
    expect(await button('Unblock')).toBeTruthy();
    expect(called('PUT /admin/customers/c1/blocked').map((c) => c.body)).toEqual([{ blocked: true }]);
  });

  it('staff see customers but cannot block', async () => {
    replies['GET /admin/auth/session'] = signedIn('staff');
    replies['GET /admin/customers?'] = ok(page([asha]));
    open('/customers');
    await screen.findByText('Asha');
    expect(screen.queryByRole('button', { name: 'Block' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Administrators' })).toBeNull();
  });

  const bina = { id: 'a1', name: 'Bina', email: 'b@example.com', role: 'super-admin', active: true };

  it('changes roles with what was seen, and shows a refusal', async () => {
    replies['GET /admin/administrators'] = ok({ items: [bina] });
    replies['PUT /admin/administrators/a1'] = refuse(409, 'LAST_SUPER_ADMIN', 'The last super-admin cannot be removed');
    open('/customers/administrators');
    await click('Make staff');
    await click('Change role');
    expect(await screen.findByText('The last super-admin cannot be removed')).toBeTruthy();
    expect(called('PUT /admin/administrators/a1')[0]?.body).toEqual({ to: { role: 'staff', active: true }, seen: { role: 'super-admin', active: true } });
  });

  it('adds one, and says when the email could not be sent', async () => {
    replies['GET /admin/administrators'] = ok({ items: [] });
    replies['POST /admin/administrators'] = ok({ ...bina, invited: false });
    open('/customers/administrators');
    await click('Add');
    expect(await screen.findByText('Enter a name and an email')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Name'), 'Bina');
    await userEvent.type(screen.getByLabelText('Email'), 'b@example.com');
    await click('Add');
    expect(await screen.findByText(/could not be sent/)).toBeTruthy();
    expect(called('POST /admin/administrators')[0]?.body).toEqual({ name: 'Bina', email: 'b@example.com', role: 'staff' });
  });
});
