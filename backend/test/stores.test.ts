import { describe, expect, it } from 'vitest';
import { ProductModel } from '../src/modules/catalogue/product.model.js';
import { verifyPassword } from '../src/modules/admins/password.js';
import {
  vendorArchiveProduct,
  vendorCreateProduct,
  vendorGetProduct,
  vendorListProducts,
  vendorUpdateProduct,
} from '../src/modules/catalogue/vendor-product.service.js';
import { StoreModel } from '../src/modules/stores/store.model.js';
import {
  adminCreateStore,
  listStores,
  registerStore,
  setStoreCommission,
  setStoreStatus,
  storeForLogin,
  updateStoreProfile,
} from '../src/modules/stores/store.service.js';
import { useDatabase } from './with-database.js';

useDatabase('stores');

const registration = (email: string, name = 'Silk House') => ({
  name,
  company: 'Silk House Pvt Ltd',
  email,
  password: 'a-strong-password-123',
  phone: '9876543210',
  address: { line: '1 MG Road', city: 'Hyderabad', state: 'Telangana', pin: '500001' },
  description: 'Handloom sarees.',
});

const product = (sku: string) => ({
  name: `Saree ${sku}`,
  sku,
  mrp: 2000,
  price: 1000,
  status: 'active',
  variants: [{ sku: `${sku}-V`, stock: 5 }],
});

describe('store registration and approval', () => {
  it('registers a pending store and refuses a duplicate email', async () => {
    const store = await registerStore(registration('shop@example.com'));
    expect(store.status).toBe('pending');
    expect(store.slug).toBe('silk-house');
    expect(store).not.toHaveProperty('passwordHash');

    await expect(registerStore(registration('shop@example.com', 'Other'))).rejects.toMatchObject({
      code: 'STORE_EMAIL_TAKEN',
    });
  });

  it('gives each same-named store a distinct slug', async () => {
    const a = await registerStore(registration('a@example.com', 'Silk House'));
    const b = await registerStore(registration('b@example.com', 'Silk House'));
    expect(a.slug).toBe('silk-house');
    expect(b.slug).toBe('silk-house-2');
  });

  it('stores the password so a vendor can sign in', async () => {
    await registerStore(registration('login@example.com'));
    const forLogin = await storeForLogin('login@example.com');
    expect(forLogin).toBeTruthy();
    expect(await verifyPassword('a-strong-password-123', forLogin!.passwordHash)).toBe(true);
  });

  it('approves, suspends, and guards against stale edits', async () => {
    const store = await registerStore(registration('approve@example.com'));
    const approved = await setStoreStatus(store.id, { status: 'approved', revision: store.revision });
    expect(approved.status).toBe('approved');

    await expect(setStoreStatus(store.id, { status: 'suspended', revision: store.revision })).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    const suspended = await setStoreStatus(store.id, { status: 'suspended', note: 'spam', revision: approved.revision });
    expect(suspended.status).toBe('suspended');
    expect(suspended.statusNote).toBe('spam');
  });

  it('lets an admin create an approved store directly and set commission', async () => {
    const store = await adminCreateStore(registration('direct@example.com', 'Direct Store'));
    expect(store.status).toBe('approved');
    const withFee = await setStoreCommission(store.id, { commissionBps: 1500, revision: store.revision });
    expect(withFee.commissionBps).toBe(1500);
  });

  it('updates the vendor profile with a revision check', async () => {
    const store = await registerStore(registration('profile@example.com'));
    const updated = await updateStoreProfile(store.id, {
      name: 'Renamed Shop',
      company: 'Silk House Pvt Ltd',
      phone: '9999999999',
      address: { line: '2 Park St', city: 'Hyderabad', state: 'Telangana', pin: '500002' },
      description: 'Updated.',
      bannerUrl: '',
      logoUrl: '',
      revision: store.revision,
    });
    expect(updated.name).toBe('Renamed Shop');
    expect(updated.address.city).toBe('Hyderabad');
    // Status and email are not changed by a profile edit.
    expect(updated.status).toBe('pending');
    expect(updated.email).toBe('profile@example.com');
  });

  it('filters the admin store list by status', async () => {
    await registerStore(registration('p1@example.com', 'Pending One'));
    const approved = await registerStore(registration('p2@example.com', 'To Approve'));
    await setStoreStatus(approved.id, { status: 'approved', revision: approved.revision });

    const pending = await listStores({ status: 'pending' });
    expect(pending.stores.map((s) => s.email)).toEqual(['p1@example.com']);
    const live = await listStores({ status: 'approved' });
    expect(live.stores.map((s) => s.email)).toEqual(['p2@example.com']);
  });
});

describe('vendor product isolation', () => {
  async function twoStores() {
    const a = await adminCreateStore(registration('store-a@example.com', 'Store A'));
    const b = await adminCreateStore(registration('store-b@example.com', 'Store B'));
    return { a, b };
  }

  it('assigns new products to the creating store', async () => {
    const { a } = await twoStores();
    const created = await vendorCreateProduct(a.id, product('AAA-1'));
    const stored = await ProductModel.findById(created.id).lean();
    expect(stored?.store?.toHexString()).toBe(a.id);
  });

  it('never lets one store see or change another store\'s products', async () => {
    const { a, b } = await twoStores();
    const made = await vendorCreateProduct(a.id, product('ISO-1'));

    // Store A sees it; store B does not.
    expect((await vendorListProducts(a.id, {})).total).toBe(1);
    expect((await vendorListProducts(b.id, {})).total).toBe(0);

    // Store A can open it; store B cannot.
    await expect(vendorGetProduct(a.id, made.id)).resolves.toBeDefined();
    await expect(vendorGetProduct(b.id, made.id)).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' });
    await expect(vendorUpdateProduct(b.id, made.id, {})).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' });
    await expect(vendorArchiveProduct(b.id, made.id)).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' });

    // Store A can archive its own.
    const archived = await vendorArchiveProduct(a.id, made.id);
    expect(archived.status).toBe('archived');
  });
});
