import { QueryClientProvider } from '@tanstack/react-query';
import { setCsrfToken } from '@shared/api/client';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openProviderWindow } from '../src/checkout/provider-window';
import { clearGuest } from '../src/store/guest';
import { routes } from '../src/routes';
import './pages';

const NUMBER = 'AAAA-BBBB-CCCC';
const A = { phone: '+919876543210', name: 'Asha', email: 'a@example.com', age: null, gender: null, hasPhoto: false };
const home = { id: 'a1', recipient: 'Asha', phone: '+919876543210', address: '1 Road', city: 'hyderabad ', state: 'Telangana', pin: '500001', label: 'Home', isDefault: true };
const work = { ...home, id: 'a2', label: 'Work', city: 'Chennai', isDefault: false };
const line = {
  variantId: '1'.repeat(24), quantity: 2, addOns: [], counted: 2, lineTotal: 200_000, problem: null as string | null, seen: null,
  item: { name: 'Red saree', slug: 'red', sku: 'R', colour: 'Red', size: '', image: null, price: 100_000, mrp: 150_000, stock: 5, addOns: [] },
};
const summary = { mrpTotal: 300_000, savings: 100_000, addOnTotal: 0, subtotal: 200_000, discount: 0, tax: null, shipping: 10_000 as number | null, total: 210_000 };
const cart = { lines: [line], quantity: 2, summary: { ...summary, shipping: null, total: 200_000 }, coupon: null };
const quote = (extra = {}) => ({ id: 'q1', lines: [line], quantity: 2, summary, coupon: null, ...extra });
const options = {
  methods: [{ id: 'm1', name: 'Standard', cost: 5_000, time: '5 days', description: '' }, { id: 'm2', name: 'Express', cost: 0, time: '', description: '' }],
  serviceCities: ['Hyderabad'], paymentAvailable: true, canLocate: false, currency: 'INR',
};
const payment = { provider: 'razorpay', keyId: 'rzp_test_x', orderId: 'order_1', amount: 210_000, currency: 'INR', seconds: 1_700, prefill: { name: 'Asha', email: '', contact: A.phone } };
const started = { number: NUMBER, paymentStatus: 'pending', payment };
const order = (extra = {}) => ({
  number: NUMBER, createdAt: '2026-12-03T10:00:00Z', placedAt: null, status: null, paymentStatus: 'pending', closed: null, canPay: true,
  lines: [{ name: 'Red saree', slug: 'red', sku: 'R', colour: 'Red', size: 'M', image: null, price: 100_000, mrp: 1, addOns: [{ id: 'x', label: 'Fall & Pico', fee: 5_000 }], quantity: 2, lineTotal: 210_000 }],
  quantity: 2, summary, currency: 'INR', coupon: null, fulfilment: { type: 'delivery', name: 'Standard', time: '5 days' },
  address: { recipient: 'Ravi', phone: '+919876500000', address: '1 Road', city: 'Hyderabad', state: 'Telangana', pin: '500001' },
  contact: { name: 'Asha', phone: A.phone, email: 'a@example.com' }, tracking: '',
  history: [{ at: '2026-12-03T10:00:00Z', status: null, payment: 'pending' }], ...extra,
});
const placed = { placedAt: '2026-12-03T10:01:00Z', status: 'new', paymentStatus: 'paid', canPay: false, history: [
  { at: '2026-12-03T10:00:00Z', status: null, payment: 'pending' }, { at: '2026-12-03T10:01:00Z', status: 'new', payment: 'paid' },
] };

type Body = Record<string, unknown>;
interface Call {
  key: string;
  body: Body;
}
let replies: Record<string, (body: Body) => Response | Promise<Response>>;
let calls: Call[];
const called = (key: string) => calls.filter((c) => c.key === key);
const refuse = (status: number, code: string, message = code) => () => Response.json({ error: { code, message } }, { status });
const ok = (body: object) => () => Response.json(body);

interface RazorpayOptions {
  key: string;
  amount: number;
  order_id: string;
  timeout: number;
  handler: (answer: unknown) => void;
  modal: { ondismiss: () => void };
}
let shown: RazorpayOptions[];
const globals = window as { Razorpay?: unknown };

beforeEach(() => {
  localStorage.clear();
  clearGuest();
  setCsrfToken(null);
  calls = [];
  shown = [];
  globals.Razorpay = class {
    constructor(private readonly given: RazorpayOptions) {}
    open() {
      shown.push(this.given);
    }
  };
  replies = {
    'GET /config/public': ok({ storeName: 'Test Store', currency: 'INR', signIn: { provider: 'code' } }),
    'GET /categories': ok({ items: [] }),
    'GET /settings/public': ok({ tagline: '', description: '', searchHints: [], social: {}, contact: { email: 'shop@example.com', phone: '', address: 'Shop road' } }),
    'GET /auth/session': ok({ customer: A, csrfToken: 'csrf' }),
    'GET /cart': ok(cart),
    'GET /wishlist': ok({ ids: [] }),
    'GET /account/addresses': ok({ items: [home, work] }),
    'GET /checkout/options': ok(options),
    'POST /checkout/quote': ok(quote()),
    'POST /orders': () => Response.json(started, { status: 201 }),
    [`POST /orders/${NUMBER}/confirm`]: ok(order(placed)),
    [`POST /orders/${NUMBER}/refresh`]: ok(order(placed)),
    [`POST /orders/${NUMBER}/pay`]: ok(started),
    [`GET /orders/${NUMBER}`]: ok(order(placed)),
  };
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Body) : {};
    calls.push({ key, body });
    return Promise.resolve((replies[key] ?? refuse(404, 'NOT_FOUND'))(body));
  }));
});
afterEach(() => {
  delete globals.Razorpay;
});

function open(path = '/checkout') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}
const payButton = () => screen.findByRole('button', { name: 'Pay ₹2,100' });
const pay = async () => {
  await userEvent.click(await payButton());
};
const windowOpen = async (n = 1) => {
  await waitFor(() => expect(shown).toHaveLength(n));
  return shown[n - 1] as RazorpayOptions;
};
const returned = { razorpay_payment_id: 'pay_1', razorpay_order_id: 'order_other', razorpay_signature: 'sig' };

describe('checkout', () => {
  it('asks guests to sign in over the page', async () => {
    replies['GET /auth/session'] = ok({ customer: null, csrfToken: null });
    const router = open();
    expect(await screen.findByRole('dialog', { name: 'Sign in' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/checkout');
    expect(called('GET /checkout/options')).toEqual([]);
  });

  it('is empty without a bag', async () => {
    replies['GET /cart'] = ok({ ...cart, lines: [], quantity: 0 });
    open();
    expect(await screen.findByText('Your bag is empty')).toBeTruthy();
  });

  it('shows the server\'s summary for the default address and first method', async () => {
    open();
    expect(await payButton()).toBeTruthy();
    expect(called('POST /checkout/quote')[0]?.body).toEqual({ addressId: 'a1', fulfilment: { type: 'delivery', methodId: 'm1' } });
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Home: Asha' }).checked).toBe(true);
    expect(screen.getByText('Shipping', { selector: 'dt' }).nextElementSibling?.textContent).toBe('₹100');
  });

  it('asks again for another address or method; Rapido only in its cities', async () => {
    open();
    await payButton();
    await userEvent.click(screen.getByRole('radio', { name: 'Delivery By Rapido' }));
    await waitFor(() => expect(called('POST /checkout/quote').at(-1)?.body.fulfilment).toEqual({ type: 'rapido' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Work: Asha' }));
    await waitFor(() => expect(called('POST /checkout/quote').at(-1)?.body).toEqual({ addressId: 'a2', fulfilment: { type: 'delivery', methodId: 'm1' } }));
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Delivery By Rapido' }).disabled).toBe(true);
  });

  it('adds an address and uses it', async () => {
    const extra = { ...home, id: 'a3', label: 'New', isDefault: false };
    replies['GET /account/addresses'] = ok({ items: [] });
    replies['POST /account/addresses'] = () => {
      replies['GET /account/addresses'] = ok({ items: [extra] });
      return Response.json(extra, { status: 201 });
    };
    open();
    expect(await screen.findByText('You have no address yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Pay/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Add address' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add address' }));
    expect(dialog.queryByRole('button', { name: 'Use my location' })).toBeNull();
    await userEvent.type(dialog.getByLabelText('Address'), '1 Road');
    await userEvent.type(dialog.getByLabelText('City'), 'Hyderabad');
    await userEvent.type(dialog.getByLabelText('PIN code'), '500001');
    await userEvent.selectOptions(dialog.getByLabelText('State'), 'Telangana');
    await userEvent.click(dialog.getByRole('button', { name: 'Save address' }));
    expect(await payButton()).toBeTruthy();
    expect(called('POST /checkout/quote').at(-1)?.body.addressId).toBe('a3');
  });

  it('fills the address in from the position, through the server', async () => {
    replies['GET /checkout/options'] = ok({ ...options, canLocate: true });
    replies['POST /checkout/locate'] = ok({ address: '9 Lane', city: 'Hyderabad', state: 'Telangana', pin: '' });
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator) as Navigator, {
      geolocation: { getCurrentPosition: (done: (p: unknown) => void) => done({ coords: { latitude: 17, longitude: 78 } }) },
    }));
    open();
    await payButton();
    await userEvent.click(screen.getByRole('button', { name: 'Add address' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add address' }));
    await userEvent.type(dialog.getByLabelText('PIN code'), '500002');
    await userEvent.click(dialog.getByRole('button', { name: 'Use my location' }));
    await waitFor(() => expect(dialog.getByLabelText<HTMLInputElement>('City').value).toBe('Hyderabad'));
    expect(dialog.getByLabelText<HTMLInputElement>('PIN code').value).toBe('500002');
    expect(called('POST /checkout/locate')[0]?.body).toEqual({ latitude: 17, longitude: 78 });
  });

  it('says when payment is unavailable', async () => {
    replies['GET /checkout/options'] = ok({ ...options, paymentAvailable: false });
    open();
    expect(await screen.findByText(/Payment is unavailable at the moment/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Pay/ })).toBeNull();
  });

  it('does not sell what is not available as chosen', async () => {
    replies['POST /checkout/quote'] = ok(quote({ lines: [{ ...line, problem: 'quantity' }] }));
    open();
    expect(await screen.findByText(/Please change your bag/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Pay/ })).toBeNull();
  });

  it('shows an error and recovers', async () => {
    replies['GET /checkout/options'] = refuse(400, 'X');
    open();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    replies['GET /checkout/options'] = ok(options);
    await userEvent.click(retry);
    expect(await payButton()).toBeTruthy();
  });

  it('shows why a total is missing', async () => {
    replies['POST /checkout/quote'] = refuse(409, 'METHOD_UNAVAILABLE', 'This delivery option is no longer available');
    open();
    expect(await screen.findByText('This delivery option is no longer available')).toBeTruthy();
  });
});

describe('paying', () => {
  it('opens the provider with what the server said, and confirms what came back', async () => {
    const router = open();
    await pay();
    const given = await windowOpen();
    expect(called('POST /orders')[0]?.body).toEqual({
      addressId: 'a1', fulfilment: { type: 'delivery', methodId: 'm1' }, quote: 'q1', key: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
    });
    expect(given).toMatchObject({ key: 'rzp_test_x', amount: 210_000, currency: 'INR', order_id: 'order_1', timeout: 1_700, name: 'Test Store' });
    given.handler(returned);
    expect(await screen.findByRole('heading', { name: 'Thank you for your order' })).toBeTruthy();
    expect(called(`POST /orders/${NUMBER}/confirm`)[0]?.body).toEqual({ paymentId: 'pay_1', signature: 'sig' });
    expect(router.state.location.pathname + router.state.location.search).toBe(`/thank-you?order=${NUMBER}`);
    await waitFor(() => expect(called('GET /cart').length).toBeGreaterThan(1));
  });

  it('a double click starts one order', async () => {
    open();
    await userEvent.dblClick(await payButton());
    await windowOpen();
    expect(called('POST /orders')).toHaveLength(1);
  });

  it('two presses before the page could react start one order and open one window', async () => {
    open();
    const button = await payButton();
    act(() => {
      button.click();
      button.click();
    });
    await windowOpen();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(called('POST /orders')).toHaveLength(1);
    expect(shown).toHaveLength(1);
  });

  it('two presses of "Try to pay again" open one window, and it can be pressed again', async () => {
    replies[`POST /orders/${NUMBER}/refresh`] = ok(order());
    open(`/payment/failure?order=${NUMBER}`);
    const button = await screen.findByRole('button', { name: 'Try to pay again' });
    act(() => {
      button.click();
      button.click();
    });
    const { modal } = await windowOpen();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(called(`POST /orders/${NUMBER}/pay`)).toHaveLength(1);
    expect(shown).toHaveLength(1);
    act(() => modal.ondismiss());
    await waitFor(() => expect(button.getAttribute('aria-disabled')).not.toBe('true'));
    await userEvent.click(button);
    await windowOpen(2);
  });

  it('a lost answer is repeated with the same key', async () => {
    const good = replies['POST /orders'];
    replies['POST /orders'] = () => Promise.reject(new TypeError('network'));
    open();
    await pay();
    expect(await screen.findByText('Could not reach the server')).toBeTruthy();
    if (good) replies['POST /orders'] = good;
    await pay();
    await windowOpen();
    const keys = called('POST /orders').map((c) => c.body.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('shows a changed total before anything is paid', async () => {
    replies['POST /orders'] = refuse(409, 'QUOTE_CHANGED');
    open();
    await payButton();
    replies['POST /checkout/quote'] = ok(quote({ id: 'q2', summary: { ...summary, total: 220_000 } }));
    await pay();
    expect(await screen.findByText('Your order changed. Please check the new total and pay again.')).toBeTruthy();
    expect(document.activeElement?.textContent).toContain('Your order changed');
    replies['POST /orders'] = () => Response.json(started, { status: 201 });
    await userEvent.click(await screen.findByRole('button', { name: 'Pay ₹2,200' }));
    await windowOpen();
    const [first, second] = called('POST /orders').map((c) => c.body);
    expect([first?.quote, second?.quote]).toEqual(['q1', 'q2']);
    expect(first?.key).not.toBe(second?.key);
  });

  it('a window that does not load pays nothing and can be tried again', async () => {
    globals.Razorpay = undefined;
    open();
    await pay();
    const script = await waitFor(() => {
      const found = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if (!found) throw new Error('not yet');
      return found;
    });
    script.dispatchEvent(new Event('error'));
    expect(await screen.findByText(/payment window could not be opened/)).toBeTruthy();
    expect(document.querySelector('script[src*="razorpay"]')).toBeNull();
    expect((await payButton()).getAttribute('aria-disabled')).not.toBe('true');
  });

  it('a closed window goes to the page that offers another try with the same order', async () => {
    replies[`POST /orders/${NUMBER}/refresh`] = ok(order());
    const router = open();
    await pay();
    (await windowOpen()).modal.ondismiss();
    expect(await screen.findByRole('heading', { name: 'The payment was not completed' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/payment/failure');
    await userEvent.click(screen.getByRole('button', { name: 'Try to pay again' }));
    const again = await windowOpen(2);
    expect(again.order_id).toBe('order_1');
    replies[`POST /orders/${NUMBER}/refresh`] = ok(order(placed));
    again.handler(returned);
    expect(await screen.findByRole('heading', { name: 'Thank you for your order' })).toBeTruthy();
    expect(called('POST /orders')).toHaveLength(1);
  });

  it('a lost confirmation is not a failed payment', async () => {
    replies[`POST /orders/${NUMBER}/confirm`] = () => Promise.reject(new TypeError('network'));
    open();
    await pay();
    (await windowOpen()).handler(returned);
    expect(await screen.findByRole('heading', { name: 'Thank you for your order' })).toBeTruthy();
  });

  it.each([undefined, 'x', {}, { razorpay_payment_id: 1 }])('a strange answer (%j) confirms nothing', async (answer) => {
    const result = openProviderWindow(payment, 'S');
    (await windowOpen()).handler(answer);
    expect(await result).toEqual({ kind: 'closed' });
  });

  it('an already paid order needs no window', async () => {
    replies['POST /orders'] = ok({ number: NUMBER, paymentStatus: 'paid', payment: null });
    open();
    await pay();
    expect(await screen.findByRole('heading', { name: 'Thank you for your order' })).toBeTruthy();
    expect(shown).toEqual([]);
  });
});

describe('result pages', () => {
  it('never believe the address: an unpaid order is not thanked for', async () => {
    replies[`POST /orders/${NUMBER}/refresh`] = ok(order());
    const router = open(`/thank-you?order=${NUMBER}`);
    expect(await screen.findByRole('heading', { name: 'Checking your payment' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/payment/success');
  });

  it('wait until the payment arrives', async () => {
    let asked = 0;
    replies[`POST /orders/${NUMBER}/refresh`] = () => Response.json(order((asked += 1) > 1 ? placed : {}));
    open(`/payment/success?order=${NUMBER}`);
    expect(await screen.findByText(/Do not pay again/)).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Thank you for your order' }, { timeout: 6_000 })).toBeTruthy();
  }, 10_000);

  it('explain money that comes back', async () => {
    replies[`POST /orders/${NUMBER}/refresh`] = ok(order({ paymentStatus: 'refund-pending', canPay: false, closed: 'expired' }));
    open(`/payment/success?order=${NUMBER}`);
    expect(await screen.findByText(/Your money will be returned/)).toBeTruthy();
  });

  it('an expired order leads back to the bag', async () => {
    replies[`POST /orders/${NUMBER}/refresh`] = ok(order({ paymentStatus: 'failed', canPay: false, closed: 'expired' }));
    open(`/payment/success?order=${NUMBER}`);
    expect(await screen.findByRole('heading', { name: 'This order was not paid in time' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to your bag' }).getAttribute('href')).toBe('/cart');
  });

  it.each(['/thank-you', '/payment/success?order=%3Cscript%3E', '/payment/failure?order=..%2Fadmin'])('%s without a number asks for nothing', async (path) => {
    open(path);
    expect(await screen.findByText('No order to show')).toBeTruthy();
    expect(calls.filter((c) => c.key.includes('/orders'))).toEqual([]);
  });

  it('another customer\'s order is an error, not a page', async () => {
    replies[`POST /orders/${NUMBER}/refresh`] = refuse(404, 'ORDER_NOT_FOUND', 'The order does not exist');
    open(`/payment/success?order=${NUMBER}`);
    expect(await screen.findByText('Your order could not be loaded')).toBeTruthy();
  });
});

describe('orders in the account', () => {
  const row = { number: NUMBER, createdAt: '2026-12-03T10:00:00Z', status: 'shipped', paymentStatus: 'paid', quantity: 2, total: 210_000, currency: 'INR', lines: [{ name: 'Red saree', image: null }] };

  it('lists them, page by page', async () => {
    replies['GET /orders?page=1'] = ok({ items: [row], page: 1, pageCount: 2 });
    replies['GET /orders?page=2'] = ok({ items: [{ ...row, status: null, paymentStatus: 'pending' }], page: 2, pageCount: 2 });
    open('/account/orders');
    expect(await screen.findByText('Shipped')).toBeTruthy();
    expect(screen.getByRole('link', { name: NUMBER }).getAttribute('href')).toBe(`/account/orders/${NUMBER}`);
    await userEvent.click(screen.getByRole('link', { name: 'Page 2' }));
    expect(await screen.findByText('Payment pending')).toBeTruthy();
  });

  it('shows an error and recovers', async () => {
    replies['GET /orders?page=1'] = refuse(400, 'X');
    open('/account/orders?page=x');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    replies['GET /orders?page=1'] = ok({ items: [row], page: 1, pageCount: 1 });
    await userEvent.click(retry);
    expect(await screen.findByText('Shipped')).toBeTruthy();
  });

  it('shows one, with its history', async () => {
    replies[`GET /orders/${NUMBER}`] = ok(order({ ...placed, tracking: 'TRACK1' }));
    open(`/account/orders/${NUMBER}`);
    expect(await screen.findByRole('heading', { name: `Order ${NUMBER}` })).toBeTruthy();
    expect(screen.getByText('Tracking number: TRACK1')).toBeTruthy();
    expect(screen.getByText('Red, M, Fall & Pico')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Products' })).getByText('₹2,100')).toBeTruthy();
    expect(screen.getAllByText('New Order Received').length).toBe(2);
    expect(screen.queryByRole('button', { name: 'Try to pay again' })).toBeNull();
  });

  it('offers to pay an unpaid one', async () => {
    replies[`GET /orders/${NUMBER}`] = ok(order());
    open(`/account/orders/${NUMBER}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Try to pay again' }));
    await windowOpen();
    expect(screen.queryByRole('link', { name: 'Invoice' })).toBeNull();
  });

  it('says when it does not exist', async () => {
    replies[`GET /orders/${NUMBER}`] = refuse(404, 'ORDER_NOT_FOUND');
    open(`/account/orders/${NUMBER}`);
    expect(await screen.findByText('Order not found')).toBeTruthy();
  });

  it('prints an invoice of a paid order only', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const router = open(`/account/orders/${NUMBER}/invoice`);
    await userEvent.click(await screen.findByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalledOnce();
    expect(await screen.findByText(/Shop road/)).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('₹1,050')).toBeTruthy();
    replies['GET /orders/ZZZZ-ZZZZ-ZZZZ'] = ok(order());
    await router.navigate('/account/orders/ZZZZ-ZZZZ-ZZZZ/invoice');
    expect(await screen.findByText('No invoice')).toBeTruthy();
  });
});

describe('tracking', () => {
  const fill = async (number: string, phone: string) => {
    await userEvent.type(await screen.findByLabelText('Order number'), number);
    await userEvent.type(screen.getByLabelText('Phone'), phone);
    await userEvent.click(screen.getByRole('button', { name: 'Track' }));
  };

  it('checks the form, then shows the status', async () => {
    replies['GET /auth/session'] = ok({ customer: null, csrfToken: null });
    replies['POST /orders/track'] = ok({
      number: NUMBER, status: 'shipped', placedAt: '', fulfilment: { type: 'delivery', name: 'Standard' }, tracking: 'T1',
      history: [{ at: '2026-12-03T10:00:00Z', status: 'new' }, { at: '2026-12-03T11:00:00Z', status: 'shipped' }],
    });
    open('/track-order');
    await fill('x', '1');
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(called('POST /orders/track')).toEqual([]);
    await userEvent.clear(screen.getByLabelText('Order number'));
    await userEvent.clear(screen.getByLabelText('Phone'));
    await fill('aaaabbbbcccc', '9876543210');
    expect(await screen.findByRole('heading', { name: 'Shipped' })).toBe(document.activeElement);
    expect(screen.getByText('Tracking number: T1')).toBeTruthy();
  });

  it('shows a refusal', async () => {
    replies['POST /orders/track'] = refuse(404, 'ORDER_NOT_FOUND', 'No order was found with this number and phone');
    open('/track-order');
    await fill(NUMBER, '9876543210');
    expect(await screen.findByText('No order was found with this number and phone')).toBeTruthy();
  });
});
