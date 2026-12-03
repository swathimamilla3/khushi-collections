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
import { fromIndia, hundredths, toIndia } from '../src/store/api';

const settings = (extra = {}) => ({
  tagline: 'Hello', description: '', searchHints: ['a', 'b'], contact: { email: '', phone: '', address: '' },
  social: { instagram: '', youtube: '', whatsapp: '' }, logo: null, footerLogo: null, favicon: null,
  addOnFees: { fallPico: 5_000, underskirt: null }, tax: { enabled: true, label: 'GST', rate: 1_250 }, serviceCities: ['Pune'], revision: 4,
  store: { name: 'Test Store', currency: 'INR' }, ...extra,
});
const method = (id: string, name: string, extra = {}) => ({ id, name, cost: 5_050, time: '', description: '', active: true, revision: 2, ...extra });
const coupon = (extra = {}) => ({
  id: 'c1', code: 'TEN', description: '', kind: 'percentage', value: 1_000, minOrder: 0, maxUses: null, startsAt: '2026-01-01T00:00:07Z', endsAt: null,
  active: true, audience: 'regular', listed: false, uses: 3, revision: 6, state: 'working', ...extra,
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
    'GET /admin/settings': ok(settings()),
    'GET /admin/shipping-methods': ok({ items: [method('m1', 'Slow'), method('m2', 'Fast')] }),
    'GET /admin/coupons?': ok({ items: [coupon()], total: 1, page: 1, pageCount: 1 }),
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
const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
async function type(label: string, value: string) {
  const field = await screen.findByLabelText(label);
  await userEvent.clear(field);
  if (value) await userEvent.type(field, value);
}

describe('what is typed', () => {
  it.each([['5', 500], ['12.5', 1_250], ['0', 0], ['99.99', 9_999], ['', null], ['1e3', null], ['-1', null], ['1.234', null], ['101', null], ['19.99', 1_999]])(
    '%s is %s hundredths', (raw, value) => expect(hundredths(raw, 10_000)).toBe(value),
  );
  it('times are India\'s', () => {
    expect(toIndia('2025-12-31T18:30:00Z')).toBe('2026-01-01T00:00');
    expect(fromIndia('2026-01-01T00:00')).toBe('2025-12-31T18:30:00.000Z');
    expect(fromIndia('nothing')).toBeNull();
  });
});

describe('settings', () => {
  it.each(['/settings/general', '/settings/fees', '/settings/shipping', '/settings/tax', '/settings/cities', '/settings/payments', '/coupons'])(
    '%s is for super-admins, and asks the server for nothing', async (path) => {
      replies['GET /admin/auth/session'] = signedIn('staff');
      open(path);
      expect(await screen.findByText('For super-admins')).toBeTruthy();
      expect(calls.map((c) => c.key).filter((k) => !/session|config/.test(k))).toEqual([]);
    },
  );

  it('general: sends all of it with what was seen, and cannot change the name', async () => {
    replies['PUT /admin/settings/general'] = (body) => Response.json(settings({ ...body, revision: 5 }));
    open('/settings/general');
    await type('Tagline', 'New');
    expect(screen.getByText('₹ (INR)')).toBeTruthy();
    expect(screen.queryByLabelText('Store name')).toBeNull();
    await type('Instagram', 'http://x');
    await click('Save');
    expect(screen.getByText('Enter an address that starts with https://')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Instagram'));
    await type('Instagram', 'https://example.com/i');
    await click('Save');
    expect(await screen.findByText('Saved. The store shows it now.')).toBeTruthy();
    expect(called('PUT /admin/settings/general')[0]?.body).toEqual({
      tagline: 'New', description: '', searchHints: ['a', 'b'], contact: { email: '', phone: '', address: '' },
      social: { instagram: 'https://example.com/i', youtube: '', whatsapp: '' }, logo: null, footerLogo: null, favicon: null, revision: 4,
    });
    await type('Tagline', 'Newer');
    await click('Save');
    await waitFor(() => expect(called('PUT /admin/settings/general')[1]?.body.revision).toBe(5));
  });

  it('a change by someone else is told, and loaded only when asked for', async () => {
    replies['PUT /admin/settings/tax'] = refuse(409, 'CONFLICT', 'Changed by someone else');
    open('/settings/tax');
    await type('Rate in percent', '18');
    await click('Save');
    expect(await screen.findByText('Changed by someone else')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Rate in percent').value).toBe('18');
    expect(called('PUT /admin/settings/tax')[0]?.body).toEqual({ tax: { enabled: true, label: 'GST', rate: 1_800 }, revision: 4 });
    replies['GET /admin/settings'] = ok(settings({ tax: { enabled: true, label: 'GST', rate: 500 }, revision: 9 }));
    await click('Load the latest and lose what I typed');
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Rate in percent').value).toBe('5'));
  });

  it('fees: empty is not offered, zero is free', async () => {
    replies['PUT /admin/settings/fees'] = (body) => Response.json(settings({ ...body, revision: 5 }));
    open('/settings/fees');
    await type('Fall & Pico', 'x');
    await click('Save');
    expect(screen.getByText('Enter an amount such as 99 or 99.50')).toBeTruthy();
    await type('Fall & Pico', '');
    await type('Underskirt', '0');
    await click('Save');
    await waitFor(() => expect(called('PUT /admin/settings/fees')[0]?.body).toEqual({ addOnFees: { fallPico: null, underskirt: 0 }, revision: 4 }));
  });

  it('cities: one in each line; unsaved ones are not lost by leaving', async () => {
    const router = open('/settings/cities');
    await type('Cities', 'Pune\n\n Chennai ');
    await act(() => router.navigate('/settings/tax'));
    expect(await screen.findByRole('dialog', { name: 'Unsaved changes' })).toBeTruthy();
    await click('Stay on page');
    replies['PUT /admin/settings/cities'] = (body) => Response.json(settings({ ...body, revision: 5 }));
    await click('Save');
    await waitFor(() => expect(called('PUT /admin/settings/cities')[0]?.body).toEqual({ serviceCities: ['Pune', 'Chennai'], revision: 4 }));
  });

  it('a failure to load can be tried again', async () => {
    replies['GET /admin/settings'] = refuse(400, 'BAD');
    open('/settings/tax');
    expect(await screen.findByText('This could not be loaded')).toBeTruthy();
    replies['GET /admin/settings'] = ok(settings());
    await click('Try again');
    expect(await screen.findByLabelText('Rate in percent')).toBeTruthy();
  });

  it('payments: what is set up, and no field to type in', async () => {
    replies['GET /admin/payment-status'] = ok({ provider: 'razorpay', environment: 'live', currency: 'INR', lastNotice: null });
    open('/settings/payments');
    expect(await screen.findByText('Customers pay with real money.')).toBeTruthy();
    expect(screen.getByText('Razorpay')).toBeTruthy();
    expect(within(screen.getByRole('main')).queryAllByRole('textbox')).toEqual([]);
  });
});

describe('shipping', () => {
  it('moves, keeping the focus, and not past the ends', async () => {
    replies['PUT /admin/shipping-methods/order'] = ok({ items: [method('m2', 'Fast'), method('m1', 'Slow')] });
    open('/settings/shipping');
    await click('Move Slow up');
    expect(called('PUT /admin/shipping-methods/order')).toEqual([]);
    await click('Move Slow down');
    await waitFor(() => expect(screen.getAllByRole('row')[1]?.textContent).toContain('Fast'));
    expect(called('PUT /admin/shipping-methods/order')[0]?.body).toEqual({ ids: ['m2', 'm1'] });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Slow down' }));
  });

  it('adds', async () => {
    open('/settings/shipping');
    await click('Add method');
    await click('Save');
    expect(screen.getByText('Enter a name')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));
    await type('Name', 'Sea');
    await type('Cost for each piece, in rupees', '0');
    replies['POST /admin/shipping-methods'] = ok(method('m3', 'Sea', { cost: 0 }));
    await click('Save');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add shipping method' })).toBeNull());
    expect(called('POST /admin/shipping-methods')[0]?.body).toEqual({ name: 'Sea', cost: 0, time: '', description: '', active: true });
  });

  it('edits, says what went wrong, and asks before it discards', async () => {
    open('/settings/shipping');
    await click('Edit Fast');
    expect(screen.getByLabelText<HTMLInputElement>('Cost for each piece, in rupees').value).toBe('50.50');
    await userEvent.click(screen.getByLabelText('Active'));
    replies['PUT /admin/shipping-methods/m2'] = refuse(409, 'CONFLICT', 'Changed by someone else');
    await click('Save');
    expect(await screen.findByText('Changed by someone else')).toBeTruthy();
    expect(called('PUT /admin/shipping-methods/m2')[0]?.body).toMatchObject({ active: false, cost: 5_050, revision: 2 });
    await click('Cancel');
    expect(screen.getByText('What you typed is not saved. Press Discard to leave it.')).toBeTruthy();
    await click('Discard');
    expect(screen.queryByRole('dialog', { name: 'Edit shipping method' })).toBeNull();
  });

  it('deletes after asking', async () => {
    open('/settings/shipping');
    await screen.findByText('Slow');
    const row = screen.getByText('Slow').closest('tr') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: 'Delete' }));
    replies['DELETE /admin/shipping-methods/m1?revision=2'] = () => new Response(null, { status: 204 });
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Delete shipping method' })).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('The shipping method was deleted.')).toBeTruthy();
  });

  it('empty says what that means', async () => {
    replies['GET /admin/shipping-methods'] = ok({ items: [] });
    open('/settings/shipping');
    expect(await screen.findByText('No shipping methods')).toBeTruthy();
  });
});

describe('coupons', () => {
  it('adds one, with India times, paise and hundredths of a percent', async () => {
    open('/coupons');
    await click('Add coupon');
    await type('Code', 'new10');
    await type('Discount in percent', '101');
    await click('Save');
    expect(screen.getByText('Enter a percentage up to 100')).toBeTruthy();
    await type('Discount in percent', '12.5');
    await type('Smallest order, in rupees', '999.50');
    await userEvent.clear(screen.getByLabelText('Starts (India time)'));
    await userEvent.type(screen.getByLabelText('Starts (India time)'), '2026-01-01T00:00');
    await userEvent.type(screen.getByLabelText('Ends (India time, optional)'), '2025-01-01T00:00');
    await click('Save');
    expect(screen.getByText('The end must be after the start')).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Ends (India time, optional)'));
    replies['POST /admin/coupons'] = refuse(409, 'COUPON_TAKEN', 'Another coupon already uses this code');
    await click('Save');
    expect(await screen.findByText('Another coupon already uses this code')).toBeTruthy();
    expect(called('POST /admin/coupons')[0]?.body).toEqual({
      code: 'NEW10', description: '', kind: 'percentage', value: 1_250, minOrder: 99_950, maxUses: null, startsAt: '2025-12-31T18:30:00.000Z', endsAt: null,
      active: true, audience: 'regular', listed: false,
    });
  });

  it('changes one: the code stays, and times stay exact', async () => {
    open('/coupons');
    await click('Edit TEN');
    expect(screen.queryByLabelText('Code')).toBeNull();
    expect(screen.getByText(/Used 3 times/)).toBeTruthy();
    await userEvent.click(screen.getByLabelText('Active'));
    replies['PUT /admin/coupons/c1'] = ok(coupon({ active: false, revision: 7 }));
    await click('Save');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit TEN' })).toBeNull());
    expect(called('PUT /admin/coupons/c1')[0]?.body).toEqual({
      description: '', kind: 'percentage', value: 1_000, minOrder: 0, maxUses: null, startsAt: '2026-01-01T00:00:07Z', endsAt: null, active: false, listed: false,
      revision: 6,
    });
  });

  it('a coupon in use cannot be deleted, and says why', async () => {
    replies['DELETE /admin/coupons/c1?revision=6'] = refuse(409, 'COUPON_USED', 'Orders use this coupon. Disable it instead.');
    open('/coupons');
    await click('Delete');
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Delete coupon' })).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Orders use this coupon. Disable it instead.')).toBeTruthy();
  });
});

describe('text with tags', () => {
  it('has buttons for bold, heading, list and link, which keep the focus and what is selected', async () => {
    replies['GET /admin/content/faqs'] = ok({ items: [], categories: [] });
    open('/content/faqs');
    await click('New FAQ');
    const field = await screen.findByLabelText<HTMLTextAreaElement>('Answer');
    await userEvent.type(field, 'one two');
    field.setSelectionRange(4, 7);
    await click('Bold');
    expect(field.value).toBe('one <strong>two</strong>');
    expect(document.activeElement).toBe(field);
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe('two');
    await click('Link');
    expect(field.value).toBe('one <strong><a href="https://">two</a></strong>');
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe('https://');
    await userEvent.clear(field);
    await userEvent.type(field, 'a{enter}b');
    field.setSelectionRange(0, 3);
    await click('List');
    expect(field.value).toBe('<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>');
    expect(screen.getByText(/Tags that work/)).toBeTruthy();
  });
});
