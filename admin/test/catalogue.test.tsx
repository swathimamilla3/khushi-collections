import { setCsrfToken } from '@shared/api/client';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const empty204 = () => new Response(null, { status: 204 });
const err = (status: number, code: string, message: string) => () =>
  Response.json({ error: { code, message } }, { status });

let replies: Record<string, (req: { body: unknown }) => Response | Promise<Response>>;
let calls: { key: string; body: unknown; csrf: string | null }[];

const call = (key: string) => calls.find((c) => c.key === key);

function sampleProduct(overrides: Record<string, unknown> = {}) {
  return {
    id: '507f1f77bcf86cd799439011',
    name: 'Kanjeevaram Silk Saree',
    slug: 'kanjeevaram-silk-saree',
    sku: 'KNJ-01',
    brand: 'Heritage',
    description: 'Pure silk saree',
    category: '507f1f77bcf86cd799439021',
    categories: [{ id: '507f1f77bcf86cd799439021', name: 'Silk', slug: 'silk', level: 'main' }],
    fabric: 'Silk',
    zariType: 'Gold Zari',
    sareeLength: '5.5m',
    blouseLength: '0.8m',
    hasBlousePiece: true,
    images: [{ url: '/api/v1/media/local/dev/img1.webp', alt: 'Front', publicId: 'dev/img1' }],
    videoUrl: null,
    price: 120_000,
    mrp: 150_000,
    flags: ['festive'],
    addOns: ['fallPico'],
    tags: ['bridal'],
    seo: { title: 'Kanjeevaram', description: 'Pure silk' },
    status: 'active',
    revision: 2,
    inOrders: false,
    variants: [
      {
        id: '507f1f77bcf86cd799439031',
        colour: { name: 'Crimson', hex: '#8c6246' },
        size: 'Free',
        sku: 'KNJ-01-CRIMSON',
        price: 120_000,
        mrp: 150_000,
        stock: 12,
        image: null,
        imagePublicId: null,
        position: 0,
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  setCsrfToken(null);
  calls = [];
  replies = {
    'GET /config/public': () => Response.json({ storeName: 'Test Store', currency: 'INR' }),
    'GET /admin/auth/session': adminSession,
    'GET /admin/categories': () =>
      Response.json({
        items: [
          {
            id: '507f1f77bcf86cd799439021',
            name: 'Silk',
            slug: 'silk',
            level: 'main',
            parent: null,
            parentName: null,
            image: null,
            imagePublicId: null,
            mobileBanner: null,
            mobileBannerPublicId: null,
            order: 1,
            active: true,
            revision: 0,
            childCount: 0,
            productCount: 1,
          },
        ],
      }),
    'GET /admin/attributes': () =>
      Response.json({
        items: [
          { id: '507f1f77bcf86cd799439041', name: 'Colour', values: ['Crimson', 'Gold'], revision: 0 },
          { id: '507f1f77bcf86cd799439042', name: 'Size', values: ['Free', 'S'], revision: 0 },
        ],
      }),
    'GET /admin/products': () =>
      Response.json({
        items: [
          {
            id: '507f1f77bcf86cd799439011',
            name: 'Kanjeevaram Silk Saree',
            slug: 'kanjeevaram-silk-saree',
            sku: 'KNJ-01',
            category: '507f1f77bcf86cd799439021',
            categoryName: 'Silk',
            price: 120_000,
            mrp: 150_000,
            status: 'active',
            flags: ['festive'],
            addOns: ['fallPico'],
            tags: ['bridal'],
            image: null,
            totalStock: 12,
            variantCount: 1,
            revision: 2,
            updatedAt: '2026-12-03T10:00:00.000Z',
          },
        ],
        page: 1,
        pageSize: 20,
        total: 1,
        pageCount: 1,
      }),
  };

  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      const stripped = url.replace('/api/v1', '');
      const key = `${init.method ?? 'GET'} ${stripped}`;
      const baseKey = `${init.method ?? 'GET'} ${stripped.split('?')[0]}`;
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ key, body, csrf: new Headers(init.headers).get('x-csrf-token') });
      const handler = replies[key] ?? replies[baseKey] ?? err(404, 'NOT_FOUND', key);
      return Promise.resolve(handler({ body }));
    }),
  );
});

let queryClient: QueryClient;

function open(path: string) {
  const client = createQueryClient();
  queryClient = client;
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

it('shows loading, error retry, empty state, and filters on the products page', async () => {
  replies['GET /admin/products'] = err(500, 'INTERNAL_ERROR', 'Something went wrong');
  const router = open('/products');
  expect(await screen.findByText('Could not load products')).toBeTruthy();

  replies['GET /admin/products'] = () =>
    Response.json({ items: [], page: 1, pageSize: 20, total: 0, pageCount: 0 });
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('No products yet')).toBeTruthy();

  await userEvent.type(screen.getByLabelText('Search'), 'Kanjeevaram');
  await userEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  expect(router.state.location.search).toContain('search=Kanjeevaram');
  expect(call('GET /admin/products?search=Kanjeevaram')).toBeDefined();
});

it('handles duplicate, archive, and delete confirmation on the products page', async () => {
  replies['POST /admin/products/507f1f77bcf86cd799439011/archive'] = () =>
    Response.json(sampleProduct({ status: 'archived', revision: 3 }));
  replies['DELETE /admin/products/507f1f77bcf86cd799439011'] = () =>
    Response.json({ action: 'archived', id: '507f1f77bcf86cd799439011' });

  open('/products');
  expect(await screen.findAllByText('Kanjeevaram Silk Saree')).toHaveLength(2);

  await userEvent.click(screen.getAllByRole('button', { name: 'Archive' })[0]!);
  await waitFor(() => expect(call('POST /admin/products/507f1f77bcf86cd799439011/archive')).toBeDefined());

  await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]!);
  expect(await screen.findByRole('heading', { name: 'Delete product' })).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Delete product' }));
  await waitFor(() => expect(call('DELETE /admin/products/507f1f77bcf86cd799439011')).toBeDefined());
});

it('creates a product with bulk variant generation, image upload and reordering', async () => {
  let uploadCount = 0;
  replies['POST /admin/media'] = () => {
    uploadCount += 1;
    return Response.json(
      {
        id: `m-${uploadCount}`,
        publicId: `dev/u-${uploadCount}`,
        url: `/api/v1/media/local/dev/u-${uploadCount}.webp`,
        width: 800,
        height: 800,
        bytes: 1200,
      },
      { status: 201 },
    );
  };
  replies['POST /admin/products'] = ({ body }) =>
    Response.json(sampleProduct({ ...(body as Record<string, unknown>), id: '507f1f77bcf86cd799439099', revision: 0 }), {
      status: 201,
    });

  open('/products/new');
  await userEvent.type(await screen.findByLabelText('Product name'), 'Chanderi Cotton Saree');
  // SKU is auto-generated from the name; variant SKUs derive from it.
  await userEvent.type(screen.getByLabelText('MRP for new variants (₹)'), '1000');
  await userEvent.type(screen.getByLabelText('Selling price for new variants (₹)'), '800');

  // Upload 2 images and reorder second before first
  const fileInput = screen.getByLabelText('Upload product images');
  const f1 = new File(['a'], 'one.png', { type: 'image/png' });
  const f2 = new File(['b'], 'two.png', { type: 'image/png' });
  await userEvent.upload(fileInput, [f1, f2]);
  expect(await screen.findByLabelText('Image 2 alt text')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Move image 2 earlier' }));

  // Generate bulk variants (Crimson, Gold x Free, S = 4 variants)
  await userEvent.click(screen.getByRole('button', { name: '+ Crimson' }));
  await userEvent.click(screen.getByRole('button', { name: '+ Gold' }));
  await userEvent.type(screen.getByLabelText('Sizes (comma-separated)'), 'Free, S');
  await userEvent.click(screen.getByRole('button', { name: 'Generate variants' }));

  await userEvent.click(screen.getByRole('button', { name: 'Create product' }));
  await waitFor(() => expect(call('POST /admin/products')).toBeDefined());

  const submitted = call('POST /admin/products')!.body as {
    images: { url: string }[];
    variants: { sku: string; stock: number }[];
    price: number;
    mrp: number;
  };
  // The product price is the lowest variant price, in paise.
  expect([submitted.price, submitted.mrp]).toEqual([80_000, 100_000]);
  expect(submitted.images.map((i) => i.url)).toEqual([
    '/api/v1/media/local/dev/u-2.webp',
    '/api/v1/media/local/dev/u-1.webp',
  ]);
  expect(submitted.variants).toHaveLength(4);
  expect(submitted.variants.map((v) => v.sku)).toEqual([
    'CHANDERI-COTTON-SARE-CRIMSON-FREE',
    'CHANDERI-COTTON-SARE-CRIMSON-S',
    'CHANDERI-COTTON-SARE-GOLD-FREE',
    'CHANDERI-COTTON-SARE-GOLD-S',
  ]);
}, 15_000);

it('edits an existing product with stock delta only, handles 409 conflict, and guards unsaved changes', async () => {
  replies['GET /admin/products/507f1f77bcf86cd799439011'] = () => Response.json(sampleProduct());
  replies['POST /admin/products/507f1f77bcf86cd799439011/variants/507f1f77bcf86cd799439031/stock'] = () =>
    Response.json({ id: '507f1f77bcf86cd799439031', stock: 15 });

  const router = open('/products/507f1f77bcf86cd799439011');
  const nameInput = await screen.findByLabelText<HTMLInputElement>('Product name');
  expect(nameInput.value).toBe('Kanjeevaram Silk Saree');

  // Make an unsaved edit and attempt to leave -> blocked by modal
  await userEvent.type(nameInput, ' Modified');
  await userEvent.click(screen.getByRole('link', { name: '← Back to products' }));
  expect(await screen.findByRole('heading', { name: 'Unsaved changes' })).toBeTruthy();

  // Stay on page keeps user on editor
  await userEvent.click(screen.getByRole('button', { name: 'Stay on page' }));
  expect(router.state.location.pathname).toBe('/products/507f1f77bcf86cd799439011');

  // Adjust stock via delta and save (conflict first, then reload/save)
  const deltaInput = screen.getByLabelText('Variant 1 stock adjustment (+/-)');
  fireEvent.change(deltaInput, { target: { value: '2' } });

  replies['PUT /admin/products/507f1f77bcf86cd799439011'] = err(
    409,
    'CONFLICT',
    'This product was changed by someone else. Reload and try again.',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText(/changed by someone else/i)).toBeTruthy();

  const savedPut = call('PUT /admin/products/507f1f77bcf86cd799439011')!.body as {
    revision: number;
    addOns: string[];
    variants: Record<string, unknown>[];
  };
  expect(savedPut.revision).toBe(2);
  expect(savedPut.addOns).toEqual(['fallPico']);
  expect(savedPut.variants[0]).toMatchObject({ id: '507f1f77bcf86cd799439031', stockDelta: 2 });
  expect(savedPut.variants[0]).not.toHaveProperty('stock');

  // Successful save clears dirty state so navigation is no longer blocked
  replies['PUT /admin/products/507f1f77bcf86cd799439011'] = () =>
    Response.json(sampleProduct({ name: 'Kanjeevaram Silk Saree Modified', revision: 3 }));
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull());

  await userEvent.click(screen.getByRole('link', { name: '← Back to products' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/products'));
}, 15_000);

it('allows leaving after confirming in the unsaved changes modal', async () => {
  replies['GET /admin/products/507f1f77bcf86cd799439011'] = () => Response.json(sampleProduct());
  const router = open('/products/507f1f77bcf86cd799439011');
  const nameInput = await screen.findByLabelText('Product name');
  await userEvent.type(nameInput, ' Dirty');
  await userEvent.click(screen.getByRole('link', { name: '← Back to products' }));
  expect(await screen.findByRole('heading', { name: 'Unsaved changes' })).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/products'));
});

it('manages categories across levels and blocks deleting in-use categories', async () => {
  replies['POST /admin/categories'] = ({ body }) =>
    Response.json({
      id: '507f1f77bcf86cd799439022',
      ...(body as Record<string, unknown>),
      slug: 'cotton',
      parentName: null,
      image: null,
      imagePublicId: null,
      mobileBanner: null,
      mobileBannerPublicId: null,
      revision: 0,
      childCount: 0,
      productCount: 0,
    }, { status: 201 });

  open('/categories/main');
  expect(await screen.findByRole('heading', { name: 'Main Categories' })).toBeTruthy();
  expect(await screen.findAllByText('Silk')).toHaveLength(2);

  // In-use category delete disables confirm button with explanation
  await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]!);
  expect(await screen.findByText(/cannot be deleted because it has 0 subcategories and 1 products/i)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete category' }).hasAttribute('disabled')).toBe(true);
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  // Create category
  await userEvent.click(screen.getByRole('button', { name: 'Add category' }));
  await userEvent.type(screen.getByLabelText('Name'), 'Cotton');
  await userEvent.click(screen.getByRole('button', { name: 'Save category' }));
  await waitFor(() => expect(call('POST /admin/categories')).toBeDefined());
});

it('shows 404 for unknown category level and manages attributes', async () => {
  open('/categories/invalid');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();

  replies['POST /admin/attributes'] = () =>
    Response.json({ id: '507f1f77bcf86cd799439043', name: 'Fabric', values: ['Silk', 'Linen'], revision: 0 }, { status: 201 });
  replies['DELETE /admin/attributes/507f1f77bcf86cd799439041'] = empty204;

  open('/attributes');
  expect(await screen.findByText('Colour')).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: 'Add attribute' }));
  await userEvent.type(screen.getByLabelText('Attribute name'), 'Fabric');
  await userEvent.type(screen.getByLabelText('Add values'), 'Silk, Linen');
  await userEvent.click(screen.getByRole('button', { name: 'Save attribute' }));
  await waitFor(() => expect(call('POST /admin/attributes')).toBeDefined());

  await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]!);
  await userEvent.click(screen.getByRole('button', { name: 'Delete attribute' }));
  await waitFor(() => expect(call('DELETE /admin/attributes/507f1f77bcf86cd799439041')).toBeDefined());
});

it('keeps what was typed when another session saves the product, warns, and answers a save with the conflict (S08-2)', async () => {
  replies['GET /admin/products/507f1f77bcf86cd799439011'] = () => Response.json(sampleProduct());
  open('/products/507f1f77bcf86cd799439011');
  const name = await screen.findByLabelText<HTMLInputElement>('Product name');
  await userEvent.type(name, ' Mine');

  // Another session saved; a background refetch brings that in.
  replies['GET /admin/products/507f1f77bcf86cd799439011'] = () =>
    Response.json(sampleProduct({ name: 'Other session name', revision: 3 }));
  await queryClient.invalidateQueries({ queryKey: ['admin-product'] });
  expect(await screen.findByText(/Someone else saved this product/)).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Product name').value).toBe('Kanjeevaram Silk Saree Mine');

  replies['PUT /admin/products/507f1f77bcf86cd799439011'] = err(409, 'CONFLICT', 'This product was changed by someone else. Reload and try again.');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(call('PUT /admin/products/507f1f77bcf86cd799439011')).toBeDefined());
  expect((call('PUT /admin/products/507f1f77bcf86cd799439011')!.body as { revision: number; name: string })).toMatchObject({
    revision: 2,
    name: 'Kanjeevaram Silk Saree Mine',
  });
  expect(screen.getByLabelText<HTMLInputElement>('Product name').value).toBe('Kanjeevaram Silk Saree Mine');

  // Only an explicit reload takes the other version.
  await userEvent.click(screen.getAllByRole('button', { name: /Reload latest/ })[0]!);
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Product name').value).toBe('Other session name'));
});

it('sends the lowest variant price as the product price, and says so (S08-4)', async () => {
  replies['GET /admin/products/507f1f77bcf86cd799439011'] = () => Response.json(sampleProduct());
  replies['PUT /admin/products/507f1f77bcf86cd799439011'] = () => Response.json(sampleProduct({ revision: 3 }));
  open('/products/507f1f77bcf86cd799439011');
  const price = await screen.findByLabelText('Variant 1 price (₹)');
  expect(screen.getByText(/The price shown in the store is the lowest variant price/)).toBeTruthy();
  fireEvent.change(price, { target: { value: '1100' } });
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(call('PUT /admin/products/507f1f77bcf86cd799439011')).toBeDefined());
  const sent = call('PUT /admin/products/507f1f77bcf86cd799439011')!.body as {
    price: number; mrp: number; variants: { price: number }[];
  };
  expect([sent.price, sent.variants[0]?.price]).toEqual([110_000, 110_000]);
});

it('keeps an open category form when the list refetches', async () => {
  open('/categories/main');
  await userEvent.click((await screen.findAllByRole('button', { name: 'Edit' }))[0]!);
  const name = await screen.findByLabelText('Name');
  await userEvent.type(name, ' typed');
  await queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
  await waitFor(() => expect(call('GET /admin/categories?level=main')).toBeDefined());
  expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Silk typed');
});
