import { QueryClientProvider } from '@tanstack/react-query';
import { setCsrfToken } from '@shared/api/client';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { routes } from '../src/routes';
import './pages';

const owner = { name: 'Owner', email: 'owner@example.com', role: 'super-admin' };
const signedIn = () => Response.json({ admin: owner, csrfToken: 'csrf-1' });
const signedOut = () => Response.json({ admin: null, csrfToken: null });
const empty = () => new Response(null, { status: 204 });
const refuse = (status: number, message: string) => () => Response.json({ error: { code: 'X', message } }, { status });

let replies: Record<string, () => Response>;
let calls: { key: string; body: unknown; csrf: string | null }[];
const call = (key: string) => calls.find((c) => c.key === key);

beforeEach(() => {
  setCsrfToken(null);
  calls = [];
  replies = {
    'GET /config/public': () => Response.json({ storeName: 'Test Store', currency: 'INR' }),
    'GET /admin/auth/session': signedOut,
  };
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ key, body, csrf: new Headers(init.headers).get('x-csrf-token') });
    return Promise.resolve((replies[key] ?? refuse(404, key))());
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

async function signIn() {
  await userEvent.type(await screen.findByLabelText('Email'), 'owner@example.com');
  await userEvent.type(screen.getByLabelText('Password'), 'a long password');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

it.each(['/', '/orders', '/any/unknown'])('asks to sign in at %s and shows no panel', async (path) => {
  open(path);
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
});

it('returns to the page that was asked for', async () => {
  const router = open('/orders?page=2');
  replies['POST /admin/auth/sign-in'] = signedIn;
  await signIn();
  expect(await screen.findByRole('button', { name: 'Sign out' })).toBeTruthy();
  expect(router.state.location.pathname + router.state.location.search).toBe('/orders?page=2');
  expect(call('POST /admin/auth/sign-in')?.body).toEqual({ email: 'owner@example.com', password: 'a long password' });
});

it('shows a refusal and forgets the password', async () => {
  replies['POST /admin/auth/sign-in'] = refuse(401, 'The email or password is wrong');
  open('/sign-in');
  await signIn();
  expect(await screen.findByText('The email or password is wrong')).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Password').value).toBe('');
});

it('needs both fields', async () => {
  open('/sign-in');
  await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
  expect(screen.getByRole('alert').textContent).toBe('Enter your email and password');
  expect(call('POST /admin/auth/sign-in')).toBeUndefined();
});

it('signs out with the CSRF token', async () => {
  replies['GET /admin/auth/session'] = signedIn;
  replies['POST /admin/auth/sign-out'] = empty;
  open('/');
  await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
  expect(call('POST /admin/auth/sign-out')?.csrf).toBe('csrf-1');
});

it('skips sign-in for a signed-in administrator', async () => {
  replies['GET /admin/auth/session'] = signedIn;
  open('/sign-in');
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy();
});

it('asks for a reset link without saying whether the email exists', async () => {
  replies['POST /admin/auth/password-reset/request'] = () => Response.json({}, { status: 202 });
  open('/forgot-password');
  await userEvent.type(await screen.findByLabelText('Email'), 'nobody@example.com');
  await userEvent.click(screen.getByRole('button', { name: 'Send link' }));
  expect(await screen.findByText(/If this email belongs/)).toBeTruthy();
});

it('says when email is not set up', async () => {
  replies['POST /admin/auth/password-reset/request'] = refuse(503, 'Email is not set up, so no link can be sent');
  open('/forgot-password');
  await userEvent.type(await screen.findByLabelText('Email'), 'nobody@example.com');
  await userEvent.click(screen.getByRole('button', { name: 'Send link' }));
  expect(await screen.findByText(/Email is not set up/)).toBeTruthy();
});

it('sets a new password from the link', async () => {
  replies['POST /admin/auth/password-reset/confirm'] = refuse(400, 'This link is invalid or has expired');
  open('/reset-password#token=abc');
  const submit = () => userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  await userEvent.type(await screen.findByLabelText('New password'), 'short');
  await submit();
  expect(screen.getByRole('alert').textContent).toMatch(/12 characters/);
  await userEvent.type(screen.getByLabelText('New password'), ' but longer now');
  await submit();
  expect(screen.getByRole('alert').textContent).toMatch(/not the same/);
  await userEvent.type(screen.getByLabelText('Repeat the password'), 'short but longer now');
  await submit();
  expect(await screen.findByText(/invalid or has expired/)).toBeTruthy();
  replies['POST /admin/auth/password-reset/confirm'] = empty;
  await submit();
  expect(await screen.findByText(/password was changed/)).toBeTruthy();
  expect(call('POST /admin/auth/password-reset/confirm')?.body).toEqual({ token: 'abc', password: 'short but longer now' });
});

it('explains an incomplete link', async () => {
  open('/reset-password');
  expect(await screen.findByText(/not complete/)).toBeTruthy();
});
