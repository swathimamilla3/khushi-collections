import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { devStoreData } from '../src/fixtures/dev-store';
import { Layout } from '../src/layout/Layout';
import { emptyStoreData, type StoreData } from '../src/store-data';

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function renderLayout(data: StoreData) {
  const router = createMemoryRouter([{ element: <Layout data={data} />, children: [{ path: '*', element: <Where /> }] }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ storeName: 'Test Store', currency: 'INR' }))));
});

describe('production data', () => {
  it('shows no newsletter form and no social buttons without real values', () => {
    renderLayout(emptyStoreData);
    expect(screen.queryByRole('button', { name: 'Subscribe' })).toBeNull();
    expect(screen.queryByText('Newsletter')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Social media shortcuts' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Cart' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Wishlist' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Account' })).toBeTruthy();
  });
});

describe('header', () => {
  it('lists only the first six categories, between All Products and Bestsellers', () => {
    renderLayout(devStoreData);
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links).toHaveLength(8);
    expect(links[0]?.textContent).toBe('All Products');
    expect(links[7]?.textContent).toBe('Bestsellers');
    expect(screen.getByRole('link', { name: 'Cart, 3 items' })).toBeTruthy();
  });

  it('searches through the URL, encoded, and ignores blank terms', async () => {
    renderLayout(devStoreData);
    const box = screen.getByRole('searchbox');
    await userEvent.type(box, '   {enter}');
    expect(screen.getByTestId('where').textContent).toBe('/');
    await userEvent.clear(box);
    await userEvent.type(box, 'red & gold{enter}');
    expect(screen.getByTestId('where').textContent).toBe('/products?search=red+%26+gold');
  });

  it('opens nested categories in the menu drawer and closes it on navigation', async () => {
    renderLayout(devStoreData);
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Silk Weaves subcategories' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Wedding subcategories' }));
    await userEvent.click(within(dialog).getByRole('link', { name: 'Bridal Reds' }));
    expect(screen.getByTestId('where').textContent).toBe('/products?category=bridal-reds');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('newsletter', () => {
  const signUp = async (email: string) => {
    await userEvent.type(screen.getByLabelText('Email address'), email);
    await userEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
  };

  it('rejects an invalid address without calling the handler', async () => {
    const subscribe = vi.fn<(email: string) => Promise<string>>();
    renderLayout({ ...emptyStoreData, subscribe });
    await signUp('nope');
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('shows the confirmation, and an error when the handler fails', async () => {
    const subscribe = vi.fn<(email: string) => Promise<string>>()
      .mockResolvedValueOnce('Thank you').mockRejectedValueOnce(new Error('x'));
    renderLayout({ ...emptyStoreData, subscribe });
    await signUp('a@b.co');
    expect(await screen.findByText('Thank you')).toBeTruthy();
    await signUp('a@b.co');
    expect(await screen.findByText(/could not sign you up/)).toBeTruthy();
  });
});
