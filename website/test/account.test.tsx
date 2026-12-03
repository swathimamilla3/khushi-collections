import { readFileSync } from 'node:fs';
import { QueryClientProvider } from '@tanstack/react-query';
import { setCsrfToken } from '@shared/api/client';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STATES } from '../src/account/addresses';
import { showPhone, tenDigits } from '../src/account/phone';
import { useWindow } from '../src/account/window-context';
import { Layout } from '../src/layout/Layout';
import { routes } from '../src/routes';
import './pages';

const firebase = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('../src/account/firebase', () => ({ sendFirebaseCode: firebase.send }));

const asha = { phone: '+919876543210', name: 'Asha', email: '', age: null, gender: null, hasPhoto: false };
const home = {
  id: 'a1', recipient: 'Asha', phone: '+919876543210', address: '1 Road', city: 'Hyderabad', state: 'Telangana',
  pin: '500001', label: 'Home', isDefault: true,
};
const work = { ...home, id: 'a2', label: 'Work', isDefault: false };

type Reply = () => Response;
let replies: Record<string, Reply>;
let calls: { key: string; body: unknown; csrf: string | null }[];

const refuse = (status: number, code: string, message: string) => () =>
  Response.json({ error: { code, message } }, { status });
const signedIn = (customer: object = asha) => () => Response.json({ customer, csrfToken: 'csrf-1' });
const signedOut = () => Response.json({ customer: null, csrfToken: null });
const empty = () => new Response(null, { status: 204 });
const provider = (signIn: object) => () => Response.json({ storeName: 'Test Store', currency: 'INR', signIn });

beforeEach(() => {
  localStorage.clear();
  setCsrfToken(null);
  firebase.send.mockReset();
  calls = [];
  replies = {
    'GET /config/public': provider({ provider: 'code', firebase: null }),
    'GET /categories': () => Response.json({ items: [] }),
    'GET /settings/public': () => Response.json({ tagline: '', description: '', searchHints: [], social: {} }),
    'GET /home': () => Response.json({ sections: [] }),
    'GET /auth/session': signedOut,
    'GET /account/addresses': () => Response.json({ items: [home, work] }),
    'GET /orders?page=1': () => Response.json({ items: [], page: 1, pageCount: 0 }),
    'POST /auth/otp/request': () => Response.json({ resendSeconds: 30 }, { status: 202 }),
  };
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ key, body, csrf: new Headers(init.headers).get('x-csrf-token') });
    return Promise.resolve((replies[key] ?? refuse(404, 'NOT_FOUND', `No reply for ${key}`))());
  }));
});

function open(path: string, tree = routes) {
  const router = createMemoryRouter(tree, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}
const call = (key: string) => calls.find((c) => c.key === key);
const dialog = () => screen.findByRole('dialog', { name: 'Sign in' });

async function enterPhone(number = '98765 43210') {
  const box = await dialog();
  await userEvent.type(await within(box).findByLabelText('Mobile number'), number);
  await userEvent.click(within(box).getByRole('button', { name: 'Send code' }));
}
async function enterCode(code = '123456') {
  await userEvent.type(await screen.findByLabelText('Code'), code);
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^(Sign in|Delete account)$/ }));
}

describe('signing in (AC4)', () => {
  it('asks on the account page, stays there, and shows it after signing in', async () => {
    const router = open('/account/addresses');
    replies['POST /auth/otp/verify'] = signedIn();
    await enterPhone();
    expect(await screen.findByText('+91 98765 43210')).toBeTruthy();
    expect(call('POST /auth/otp/request')?.body).toEqual({ phone: '+919876543210' });
    replies['GET /auth/session'] = signedIn();
    await enterCode();
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Sign in' })).toBeNull();
    expect(call('POST /auth/otp/verify')?.body).toEqual({ phone: '+919876543210', code: '123456' });
    expect(router.state.location.pathname).toBe('/account/addresses');
  });

  it('opens over any page and returns there', async () => {
    function Page() {
      const { signIn } = useWindow();
      return <button onClick={signIn}>Buy</button>;
    }
    const router = open('/some/page?x=1', [{ element: <Layout />, children: [{ path: '*', element: <Page /> }] }]);
    replies['POST /auth/otp/verify'] = signedIn();
    await userEvent.click(await screen.findByRole('button', { name: 'Buy' }));
    await enterPhone();
    await enterCode();
    expect(await screen.findByText('Welcome back, Asha.')).toBeTruthy();
    expect(router.state.location.pathname + router.state.location.search).toBe('/some/page?x=1');
  });

  it('does not ask again after the window was closed, but offers a button', async () => {
    open('/account');
    await dialog();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await dialog()).toBeTruthy();
  });

  it('closes with Escape and makes the page inert meanwhile', async () => {
    open('/account');
    const box = await dialog();
    expect(screen.getByRole('main', { hidden: true }).closest('[inert]')).toBeTruthy();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
  });

  it('edits the number and keeps what was typed', async () => {
    open('/account');
    await enterPhone();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit number' }));
    expect(screen.getByLabelText<HTMLInputElement>('Mobile number').value).toBe('98765 43210');
  });

  it('sends again only after the wait', async () => {
    replies['POST /auth/otp/request'] = () => Response.json({ resendSeconds: 1 }, { status: 202 });
    open('/account');
    await enterPhone();
    expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Send again in 1 s' })).disabled).toBe(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Send again' }, { timeout: 3000 }));
    expect(await screen.findByText('A new code was sent.')).toBeTruthy();
    expect(calls.filter((c) => c.key === 'POST /auth/otp/request')).toHaveLength(2);
  });

  it('refuses bad numbers and codes without asking the server', async () => {
    open('/account');
    await enterPhone('12345');
    expect(await screen.findByText(/10-digit Indian/)).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Mobile number'));
    await enterPhone();
    await enterCode('12a');
    expect(screen.getByText('Enter the 6-digit code')).toBeTruthy();
    expect(call('POST /auth/otp/verify')).toBeUndefined();
  });

  it('shows what the server says, and hides its faults', async () => {
    replies['POST /auth/otp/verify'] = refuse(400, 'OTP_INVALID', 'The code is wrong or has expired');
    open('/account');
    await enterPhone();
    await enterCode();
    expect(await screen.findByText('The code is wrong or has expired')).toBeTruthy();
    replies['POST /auth/otp/verify'] = refuse(500, 'INTERNAL', 'secret detail');
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/Something went wrong/)).toBeTruthy();
  });

  it('asks a new customer for a profile, of which only the name is needed', async () => {
    const fresh = { ...asha, name: '' };
    replies['POST /auth/otp/verify'] = signedIn(fresh);
    replies['PUT /account/profile'] = () => Response.json({ customer: asha });
    open('/account');
    await enterPhone();
    await enterCode();
    const box = within(await dialog());
    const name = await box.findByLabelText('Name');
    await userEvent.click(box.getByRole('button', { name: 'Save' }));
    expect(box.getByText('Enter your name')).toBeTruthy();
    await userEvent.type(name, ' Asha ');
    await userEvent.click(box.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await screen.findByLabelText<HTMLInputElement>('Name')).value).toBe('Asha');
    expect(call('PUT /account/profile')).toMatchObject({
      body: { name: 'Asha', email: '', age: null, gender: null }, csrf: 'csrf-1',
    });
  });

  it.each([{ provider: 'none', firebase: null }, undefined])('says when it is unavailable (%j)', async (signIn) => {
    replies['GET /config/public'] = () => Response.json({ storeName: 'S', currency: 'INR', signIn });
    open('/account');
    expect(await within(await dialog()).findByText(/unavailable/)).toBeTruthy();
    expect(screen.queryByLabelText('Mobile number')).toBeNull();
  });

  it('exchanges a Firebase token', async () => {
    const keys = { projectId: 'p', apiKey: 'k', authDomain: 'd', appId: 'a' };
    replies['GET /config/public'] = provider({ provider: 'firebase', firebase: keys });
    replies['POST /auth/firebase'] = signedIn();
    firebase.send.mockResolvedValue((code: string) => Promise.resolve(`token-${code}`));
    open('/account');
    await enterPhone();
    await enterCode();
    expect(await screen.findByText('Welcome back, Asha.')).toBeTruthy();
    expect(firebase.send).toHaveBeenCalledWith(keys, '+919876543210');
    expect(call('POST /auth/firebase')?.body).toEqual({ idToken: 'token-123456' });
    expect(call('POST /auth/otp/request')).toBeUndefined();
  });

  it('keeps nothing in the browser', async () => {
    replies['POST /auth/otp/verify'] = signedIn();
    open('/account');
    await enterPhone();
    await enterCode();
    await screen.findByText('Welcome back, Asha.');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/csrf|98765/);
  });

  it('asks for the session once', async () => {
    open('/products');
    await screen.findAllByText('Test Store');
    expect(calls.filter((c) => c.key === 'GET /auth/session')).toHaveLength(1);
  });
});

describe('the account links of the store (S05-1)', () => {
  const where = (router: ReturnType<typeof open>) => router.state.location.pathname + router.state.location.search;
  const tree = [{ element: <Layout />, children: [{ path: '*', element: <p>Page</p> }] }];
  const icon = () => screen.findByRole('link', { name: 'Account' });
  /** Known once the link says that it opens a window. */
  const ready = async () => waitFor(async () => expect((await icon()).getAttribute('aria-haspopup')).toBe('dialog'));
  const openMenu = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    return within(await screen.findByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'Account' });
  };

  it('sign in from the header, staying on the page', async () => {
    replies['POST /auth/otp/verify'] = signedIn();
    const router = open('/products?page=2', tree);
    await ready();
    await userEvent.click(await icon());
    await enterPhone();
    await enterCode();
    expect(await screen.findByText('Welcome back, Asha.')).toBeTruthy();
    expect(where(router)).toBe('/products?page=2');
    await userEvent.click(await icon());
    await waitFor(() => expect(where(router)).toBe('/account'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('change nothing when the window is closed, and get the focus back', async () => {
    const router = open('/products?page=2', tree);
    await ready();
    await userEvent.click(await icon());
    await within(await dialog()).findByLabelText('Mobile number');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.activeElement).toBe(await icon());
    expect(where(router)).toBe('/products?page=2');
  });

  it('sign in from the phone menu, which closes and whose button gets the focus back', async () => {
    const router = open('/products?page=2', tree);
    await ready();
    await userEvent.click(await openMenu());
    await within(await dialog()).findByLabelText('Mobile number');
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open menu' }));
    expect(where(router)).toBe('/products?page=2');
  });

  it('lead to the account when signed in', async () => {
    replies['GET /auth/session'] = signedIn();
    const router = open('/products', tree);
    await screen.findByText('Page');
    await userEvent.click(await openMenu());
    await waitFor(() => expect(where(router)).toBe('/account'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['failed', refuse(400, 'X', 'x')],
    ['is loading', () => new Promise<Response>(() => undefined) as unknown as Response],
  ])('stay links while the session %s', async (_name, reply) => {
    replies['GET /auth/session'] = reply;
    const router = open('/products', tree);
    await userEvent.click(await icon());
    await waitFor(() => expect(where(router)).toBe('/account'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('account', () => {
  beforeEach(() => {
    replies['GET /auth/session'] = signedIn();
  });

  it('shows an error and recovers', async () => {
    replies['GET /auth/session'] = refuse(400, 'X', 'x');
    open('/account');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    replies['GET /auth/session'] = signedIn();
    await userEvent.click(retry);
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeTruthy();
  });

  it('shows the phone read only and saves the profile', async () => {
    replies['PUT /account/profile'] = () => Response.json({ customer: { ...asha, name: 'Asha Rao', age: 31 } });
    open('/account');
    expect((await screen.findByLabelText<HTMLInputElement>('Phone')).readOnly).toBe(true);
    await userEvent.type(screen.getByLabelText('Age (optional)'), '31');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('Your profile was saved.')).toBeTruthy();
    expect(call('PUT /account/profile')?.body).toMatchObject({ age: 31 });
    expect(await screen.findByText(/Asha Rao ·/)).toBeTruthy();
  });

  it('refuses a file that is no picture', async () => {
    open('/account');
    const input = await screen.findByLabelText('Photo');
    fireEvent.change(input, { target: { files: [new File(['x'], 'x.txt', { type: 'text/plain' })] } });
    expect(await screen.findByText('Choose a JPEG, PNG or WebP picture')).toBeTruthy();
    expect(call('PUT /account/photo')).toBeUndefined();
  });

  it.each([['Sign out', '/auth/sign-out'], ['Sign out everywhere', '/auth/sign-out-everywhere']])('%s', async (name, path) => {
    replies[`POST ${path}`] = empty;
    const router = open('/account');
    await userEvent.click(await screen.findByRole('button', { name }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(call(`POST ${path}`)?.csrf).toBe('csrf-1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks to sign in when the session ended elsewhere', async () => {
    open('/account');
    await screen.findByRole('heading', { name: 'Profile' });
    replies['GET /auth/session'] = signedOut;
    replies['GET /account/addresses'] = refuse(401, 'SIGNED_OUT', 'Please sign in');
    await userEvent.click(screen.getByRole('link', { name: 'Addresses' }));
    expect(await dialog()).toBeTruthy();
  });

  it('deletes the account after a code', async () => {
    replies['POST /account/deletion/otp'] = () => Response.json({ resendSeconds: 30 }, { status: 202 });
    replies['DELETE /account'] = refuse(400, 'OTP_INVALID', 'The code is wrong or has expired');
    const router = open('/account');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete my account' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Send code' }));
    await enterCode();
    expect(await screen.findByText(/wrong or has expired/)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/account');
    replies['DELETE /account'] = empty;
    await userEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(await screen.findByText('Your account was deleted.')).toBeTruthy();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(call('DELETE /account')?.body).toEqual({ code: '123456' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('has an empty order list', async () => {
    open('/account/orders');
    expect(await screen.findByText('No orders yet')).toBeTruthy();
  });
});

describe('addresses', () => {
  beforeEach(() => {
    replies['GET /auth/session'] = signedIn();
  });

  it('marks the default and makes another the default', async () => {
    replies['PUT /account/addresses/a2'] = () => Response.json({ ...work, isDefault: true });
    open('/account/addresses');
    await userEvent.click(await screen.findByRole('button', { name: 'Make Work the default' }));
    await waitFor(() => expect(call('PUT /account/addresses/a2')?.body).toMatchObject({ isDefault: true, city: 'Hyderabad' }));
    expect(screen.queryByRole('button', { name: 'Make Home the default' })).toBeNull();
  });

  it('adds one, with the errors next to the fields', async () => {
    replies['GET /account/addresses'] = () => Response.json({ items: [] });
    replies['POST /account/addresses'] = () => Response.json(home, { status: 201 });
    open('/account/addresses');
    await userEvent.click(await screen.findByRole('button', { name: 'Add address' }));
    const box = within(await screen.findByRole('dialog'));
    await userEvent.click(box.getByRole('button', { name: 'Save address' }));
    for (const error of ['Enter the address', 'Enter the city', 'Choose a state', 'Enter a 6-digit PIN code']) {
      expect(box.getByText(error, { selector: '[role=alert]' })).toBeTruthy();
    }
    await userEvent.type(box.getByLabelText('Address'), '1 Road');
    await userEvent.type(box.getByLabelText('City'), 'Hyderabad');
    await userEvent.selectOptions(box.getByLabelText('State'), 'Telangana');
    await userEvent.type(box.getByLabelText('PIN code'), '500001');
    replies['GET /account/addresses'] = () => Response.json({ items: [home] });
    await userEvent.click(box.getByRole('button', { name: 'Save address' }));
    expect(await screen.findByText('The address was saved.')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeTruthy();
    expect(call('POST /account/addresses')).toMatchObject({ csrf: 'csrf-1', body: { recipient: 'Asha', pin: '500001' } });
  });

  it('edits without sending the id in the body', async () => {
    replies['PUT /account/addresses/a1'] = () => Response.json(home);
    open('/account/addresses');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Home' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save address' }));
    await screen.findByText('The address was saved.');
    expect(call('PUT /account/addresses/a1')?.body).not.toHaveProperty('id');
  });

  it('removes one after asking, and shows a failure', async () => {
    replies['DELETE /account/addresses/a2'] = refuse(404, 'ADDRESS_NOT_FOUND', 'The address does not exist');
    open('/account/addresses');
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Work' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove address' }));
    expect(await screen.findByText('The address does not exist')).toBeTruthy();
    replies['DELETE /account/addresses/a2'] = empty;
    await userEvent.click(screen.getByRole('button', { name: 'Remove address' }));
    expect(await screen.findByText('The address was removed.')).toBeTruthy();
  });

  it('shows an error and recovers', async () => {
    replies['GET /account/addresses'] = refuse(400, 'X', 'x');
    open('/account/addresses');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    replies['GET /account/addresses'] = () => Response.json({ items: [home] });
    await userEvent.click(retry);
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeTruthy();
  });

  it('offers the states the server accepts', () => {
    const server = readFileSync('../backend/src/modules/customers/address.ts', 'utf8');
    const list = /STATES = \[([\s\S]*?)\]/.exec(server)?.[1] ?? '';
    expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...STATES]);
  });
});

describe('phone numbers', () => {
  it.each(['9876543210', '+91 98765 43210', '09876543210', '91-9876543210'])('reads %s', (input) => {
    expect(tenDigits(input)).toBe('9876543210');
  });
  it.each(['', '1234567890', '+14155550100', '98765432101'])('refuses %j', (input) => {
    expect(tenDigits(input)).toBeNull();
  });
  it('are shown in groups', () => expect(showPhone('+919876543210')).toBe('+91 98765 43210'));
});
