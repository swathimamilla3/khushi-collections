import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout } from '../src/layout/Layout';
import { Footer } from '../src/layout/Footer';
import type { StoreData } from '../src/store-data';

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

const emptyStoreData: StoreData = {
  categories: [], categoriesStatus: 'ready', retryCategories: () => undefined,
  searchHints: [], social: {}, logo: '/l.webp', footerLogo: '/f.webp', cartCount: 0, wishlistCount: 0,
};

const leaf = (name: string) => ({ name, slug: name.toLowerCase().replace(/ /g, '-'), children: [] });
const categories = [
  { ...leaf('Silk'), children: [{ ...leaf('Wedding'), children: [leaf('Bridal Reds')] }] },
  ...['B', 'C', 'D', 'E', 'F', 'G'].map(leaf),
];

let categoriesResponse: () => Response;

function wrap(element: ReactNode) {
  const router = createMemoryRouter([{ path: '*', element }]);
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
}

function renderLayout() {
  const router = createMemoryRouter([{ element: <Layout />, children: [{ path: '*', element: <Where /> }] }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  categoriesResponse = () => Response.json({ items: categories });
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(
    url.endsWith('/categories') ? categoriesResponse()
    : url.endsWith('/settings/public') ? Response.json({ tagline: 'Our tagline', description: '', searchHints: ['silk'], social: { instagram: 'https://example.com/i', youtube: 'javascript:alert(1)', whatsapp: '' } })
    : Response.json({ storeName: 'Test Store', currency: 'INR' }),
  )));
});

describe('store data', () => {
  it('shows no newsletter form or social links without real values', () => {
    wrap(<Footer data={emptyStoreData} />);
    expect(screen.queryByRole('button', { name: 'Subscribe' })).toBeNull();
    expect(screen.queryByText('Newsletter')).toBeNull();
    expect(screen.queryByRole('link', { name: /new tab/ })).toBeNull();
  });

  it('shows settings from the API and drops unsafe links', async () => {
    renderLayout();
    expect(await screen.findByText('Our tagline')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /Instagram/ }).length).toBe(1);
    expect(screen.queryByRole('link', { name: /YouTube/ })).toBeNull();
    expect(screen.getByPlaceholderText('Search for silk')).toBeTruthy();
  });

  it('requests each resource once', async () => {
    renderLayout();
    await screen.findByText('Our tagline');
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => url);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('keeps the main links and offers a retry when categories fail', async () => {
    categoriesResponse = () => Response.json({}, { status: 404 });
    renderLayout();
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(within(screen.getByRole('dialog')).getByRole('link', { name: 'All Products' })).toBeTruthy();
    categoriesResponse = () => Response.json({ items: categories });
    await userEvent.click(retry);
    expect(await within(screen.getByRole('dialog')).findByRole('link', { name: 'Silk' })).toBeTruthy();
  });

  it('shows a loading state for categories', () => {
    renderLayout();
    expect(screen.getByRole('status', { name: 'Loading categories' })).toBeTruthy();
  });
});

describe('header', () => {
  it('lists only the first six categories, between All Products and Bestsellers', async () => {
    localStorage.setItem('store.bag', JSON.stringify([{ variantId: 'a'.repeat(24), quantity: 3 }]));
    renderLayout();
    const mainNav = screen.getByRole('navigation', { name: 'Main' });
    await within(mainNav).findByRole('link', { name: 'Silk' });
    const links = within(mainNav).getAllByRole('link');
    expect(links).toHaveLength(8);
    expect(links[0]?.textContent).toBe('All Products');
    expect(links[7]?.textContent).toBe('Bestsellers');
    expect(screen.getByRole('link', { name: 'Cart, 3 items' })).toBeTruthy();
  });

  it('searches through the URL, encoded, and ignores blank terms', async () => {
    renderLayout();
    await within(screen.getByRole('navigation', { name: 'Main' })).findByRole('link', { name: 'Silk' });
    const box = screen.getByRole('combobox');
    await userEvent.type(box, '   {enter}');
    expect(screen.getByTestId('where').textContent).toBe('/');
    await userEvent.clear(box);
    await userEvent.type(box, 'red & gold{enter}');
    expect(screen.getByTestId('where').textContent).toBe('/products?search=red+%26+gold');
  });

  it('opens nested categories in the menu drawer and closes it on navigation', async () => {
    renderLayout();
    await within(screen.getByRole('navigation', { name: 'Main' })).findByRole('link', { name: 'Silk' });
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Silk subcategories' }));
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
    wrap(<Footer data={{ ...emptyStoreData, subscribe }} />);
    await signUp('nope');
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('shows the confirmation, and an error when the handler fails', async () => {
    const subscribe = vi.fn<(email: string) => Promise<string>>()
      .mockResolvedValueOnce('Thank you').mockRejectedValueOnce(new Error('x'));
    wrap(<Footer data={{ ...emptyStoreData, subscribe }} />);
    await signUp('a@b.co');
    expect(await screen.findByText('Thank you')).toBeTruthy();
    await signUp('a@b.co');
    expect(await screen.findByText(/could not sign you up/)).toBeTruthy();
  });
});
