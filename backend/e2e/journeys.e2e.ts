import type { Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { ADMIN, type Size, useStore } from './store.js';

const store = useStore('e2e');
afterEach(() => expect(store.problems()).toEqual([]));

let people = 0;
const newPhone = () => `98765${String((people += 1)).padStart(5, '0')}`;
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });

async function addFirstProduct(page: Page) {
  await page.goto('/products');
  await page.locator('main article a[href^="/product/"]').first().click();
  await page.waitForURL(/\/product\//);
  await store.fits(page);
  await button(page, 'Add to Bag').locator('visible=true').click();
  await page.getByRole('link', { name: 'Go to Cart' }).click();
  await page.waitForURL(/\/cart/);
  await page.getByRole('list', { name: 'Products in your bag' }).waitFor();
  await store.fits(page);
}

/** From the window that opens, as a customer whom nobody knows yet. */
async function signIn(page: Page, phone: string) {
  const window = page.getByRole('dialog');
  await window.getByLabel('Mobile number').fill(phone);
  await window.getByRole('button', { name: 'Send code' }).click();
  await window.getByLabel('Code').waitFor();
  const code = () => [...store.codes].find(([to]) => to.endsWith(phone))?.[1];
  await expect.poll(code).toBeTruthy();
  await window.getByLabel('Code').fill(code() ?? '');
  await window.getByRole('button', { name: 'Sign in' }).click();
  await window.getByLabel('Name').fill('Asha Kumar');
  await window.getByRole('button', { name: /^(Save|Continue)/ }).click();
  await window.waitFor({ state: 'detached' });
}

async function addAddress(page: Page, phone: string) {
  await button(page, 'Add address').click();
  const window = page.getByRole('dialog');
  await window.getByLabel('Recipient').fill('Asha Kumar');
  await window.getByLabel('Phone').fill(phone);
  await window.getByLabel('Address', { exact: true }).fill('12 Temple Road');
  await window.getByLabel('City').fill('Chennai');
  await window.getByLabel('PIN code').fill('600001');
  await window.getByLabel('State').selectOption('Tamil Nadu');
  await window.getByRole('button', { name: /^Save/ }).click();
  await window.waitFor({ state: 'hidden' });
}

/** Everything but paying. */
async function prepareOrder(page: Page, phone: string) {
  await addFirstProduct(page);
  await page.getByRole('link', { name: /checkout/i }).last().click();
  await page.waitForURL(/\/checkout/);
  await signIn(page, phone);
  await addAddress(page, phone);
  await store.fits(page);
}

async function order(page: Page, { closeFirst = false } = {}): Promise<string> {
  await prepareOrder(page, newPhone());
  if (closeFirst) store.window.push('close');
  await button(page, /^Pay ₹/).click();
  if (closeFirst) {
    await page.waitForURL(/\/payment\/failure/);
    await store.fits(page);
    await button(page, 'Try to pay again').click();
  }
  await heading(page, /Thank you|Payment received|Order placed/i).first().waitFor();
  await store.fits(page);
  const number = /[0-9A-Z]{4}-?[0-9A-Z-]{8,}/.exec(new URL(page.url()).searchParams.get('order') ?? '')?.[0];
  if (!number) throw new Error('No order number');
  return number;
}

async function adminSignIn(page: Page) {
  await page.goto('/admin/sign-in');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Password').fill(ADMIN.password);
  await button(page, 'Sign in').click();
  await heading(page, 'Dashboard').waitFor();
  await store.fits(page);
}

describe.each<Size>(['desktop', 'mobile'])('a customer at %s width', (size) => {
  it('finds, filters, wishes and reads without an account', async () => {
    const page = await store.visitor(size);
    await page.goto('/');
    await heading(page, 'Journey Store').first().waitFor({ state: 'attached' });
    await store.fits(page);
    await page.goto('/products?search=silk');
    await page.locator('main article').first().waitFor();
    expect(await page.locator('main article').count()).toBeGreaterThan(0);
    await page.goto('/products?minPrice=1&sort=price-asc');
    await page.locator('main article').first().click();
    await page.waitForURL(/\/product\//);
    await button(page, 'Add to wishlist').click();
    await button(page, 'In your wishlist').waitFor();
    await page.goto('/wishlist');
    await page.locator('main article').first().waitFor();
    for (const url of ['/about', '/contact', '/blogs', '/faqs', '/shipping', '/track-order']) {
      await page.goto(url);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await store.fits(page);
    }
  });

  it('buys: bag, sign-in, address, payment, account', async () => {
    const page = await store.visitor(size);
    const number = await order(page);
    await page.goto(`/account/orders/${number}`);
    await page.getByText(number).first().waitFor();
    await page.getByText('Paid').first().waitFor();
    await store.fits(page);
    await page.goto(`/account/orders/${number}/invoice`);
    await page.getByText(number).first().waitFor();
    await store.jobs();
    await page.goto('/cart');
    await page.getByText('Your bag is empty').waitFor();
  });

  it('closes the payment window and pays the second time, once', async () => {
    const before = store.mock.payments.size;
    const page = await store.visitor(size);
    await order(page, { closeFirst: true });
    expect(store.mock.payments.size).toBe(before + 1);
  });
});

describe.each<Size>(['desktop', 'mobile'])('the owner at %s width', (size) => {
  it('adds a product that the store then sells', async () => {
    const page = await store.visitor(size);
    await adminSignIn(page);
    await page.goto('/admin/products/new');
    const name = `Journey saree ${size}`;
    await page.getByLabel('Product name').fill(name);
    await page.getByLabel('Product SKU').fill(`JOURNEY-${size.toUpperCase()}`);
    await page.getByLabel('MRP for new variants (₹)').fill('2000');
    await page.getByLabel('Selling price for new variants (₹)').fill('1500');
    await page.getByLabel('Status').selectOption('active');
    await page.getByLabel('Colour name', { exact: true }).fill('Crimson');
    await button(page, 'Add colour').click();
    await page.getByLabel('Sizes (comma-separated)').fill('Free Size');
    await page.getByLabel('Initial stock', { exact: true }).fill('4');
    await button(page, 'Generate variants').click();
    await store.fits(page);
    await page.locator('button[type=submit]').last().click();
    await page.waitForURL(/\/admin\/products\/(?!new)/);
    const shop = await store.visitor(size);
    await shop.goto(`/products?search=${encodeURIComponent(name)}`);
    await shop.getByRole('link', { name }).first().click();
    await shop.waitForURL(/\/product\//);
    await shop.getByRole('heading', { level: 1, name, exact: true }).waitFor();
    await shop.getByText('₹1,500').first().waitFor();
    await button(shop, 'Add to Bag').locator('visible=true').waitFor();
  });

  it('makes a coupon', async () => {
    const page = await store.visitor(size);
    await adminSignIn(page);
    await page.goto('/admin/coupons');
    await button(page, 'Add coupon').click();
    const window = page.getByRole('dialog');
    const code = `JOURNEY${size.toUpperCase()}`;
    await window.getByLabel('Code').fill(code);
    await window.getByLabel('Discount in percent').fill('10');
    await window.getByRole('button', { name: 'Save' }).click();
    await page.getByText(code).first().waitFor();
    await store.fits(page);
  });

  it('packs, ships and delivers an order, and refunds another', async () => {
    const customer = await store.visitor('desktop');
    const [first, second] = [await order(customer), await order(await store.visitor('desktop'))];
    const page = await store.visitor(size);
    await adminSignIn(page);
    await page.goto(`/admin/orders/${first}`);
    for (const step of ['Order Packed', 'Shipped', 'Out for Delivery', 'Delivered']) {
      await button(page, step).click();
      await button(page, step).waitFor({ state: 'detached' });
    }
    await page.getByText('This order is finished.').waitFor();
    await store.fits(page);
    await customer.goto(`/account/orders/${first}`);
    await customer.getByText('Delivered').first().waitFor();

    await page.goto(`/admin/orders/${second}`);
    await button(page, 'Cancel order').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click();
    await page.getByText('This order is finished.').waitFor();
    await button(page, 'Refund').click();
    await page.getByRole('dialog').getByRole('button', { name: /^Refund ₹/ }).click();
    await page.getByText('Refunded').first().waitFor();
    await store.fits(page);
    await page.goto('/admin/audit-log');
    await page.getByRole('cell', { name: 'Asked for a refund' }).first().waitFor();
  });

  it('changes the store, and is asked before losing what was typed', async () => {
    const page = await store.visitor(size);
    await adminSignIn(page);
    await page.goto('/admin/settings/general');
    const tagline = `Woven for ${size}`;
    await page.getByLabel('Tagline').fill(tagline);
    await button(page, 'Save').click();
    await page.getByText('Saved. The store shows it now.').waitFor();
    const shop = await store.visitor('desktop');
    await shop.goto('/');
    await shop.getByText(tagline).first().waitFor({ state: 'attached' });
    await page.getByLabel('Tagline').fill('Not saved');
    if (size === 'desktop') {
      await page.getByRole('link', { name: 'Dashboard' }).first().click();
      await page.getByRole('dialog').getByRole('heading', { name: 'Unsaved changes' }).waitFor();
    }
  });
});

describe('while a new version is installed', () => {
  it('a page whose file is gone is loaded anew, once, and nothing is ordered before', async () => {
    const page = await store.visitor('desktop');
    await page.goto('/');
    let asked = 0;
    const isGone = (url: URL) => /\/assets\/(FaqsPage|PaymentPages)-/.test(url.pathname);
    await page.route(isGone, (route) => {
      asked += 1;
      return asked === 1 ? route.fulfill({ status: 404, body: '' }) : route.fallback();
    });
    // In the footer, so inside the app.
    await page.locator('footer a[href="/faqs"]').first().click();
    await heading(page, 'Frequently Asked Questions').waitFor();
    expect(asked).toBeGreaterThan(1);
    await page.unroute(isGone);

    await page.route(isGone, (route) => route.fulfill({ status: 404, body: '' }));
    const before = store.mock.orders.size;
    await prepareOrder(page, newPhone());
    await button(page, /^Pay ₹/).click();
    // Once by itself; then it says so.
    await page.waitForEvent('load');
    await button(page, /^Pay ₹/).click();
    await page.getByRole('alert').first().waitFor();
    expect(store.mock.orders.size).toBe(before);
    // The answers with 404 are what this is about.
    expect(store.problems().filter((p) => !p.includes('404') && !p.includes('dynamically imported'))).toEqual([]);
  });
});

describe('only who may', () => {
  it('shows the admin panel to nobody who is not signed in', async () => {
    const page = await store.visitor('desktop');
    await page.goto('/admin/orders');
    await page.waitForURL(/\/admin\/sign-in/);
    const answer = await page.request.get('/api/v1/admin/orders');
    expect(answer.status()).toBe(401);
  });

  it('says that a page does not exist', async () => {
    const page = await store.visitor('mobile');
    expect((await page.goto('/no-such-page'))?.status()).toBe(404);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await store.fits(page);
    // Chrome reports the status of the page itself.
    expect(store.problems().every((p) => p.includes('404'))).toBe(true);
  });
});
