import net from 'node:net';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AdminModel, createFirstAdmin } from '../src/modules/admins/admin.js';
import { hashPassword, verifyPassword } from '../src/modules/admins/password.js';
import { ProductModel, VariantModel } from '../src/modules/catalogue/product.model.js';
import { saveSettings } from '../src/modules/settings/settings.js';
import { checkConnectedHosts, checkSeedTarget } from '../src/seed/guard.js';
import { seedCatalogue } from '../src/seed/seed.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

const database = useDatabase('seed');
const app = testApp();

describe('seed target', () => {
  const remote = 'mongodb+srv://user:hunter2@canary.example/shop';
  const check = (uri: string, ...args: string[]) => checkSeedTarget('development', uri, args);

  it.each([
    'mongodb://localhost:27017/shop',
    'mongodb://127.0.0.1/shop',
    'mongodb://[::1]:27017/shop',
    'mongodb://u:p@localhost:1,127.0.0.1:2/shop',
  ])('accepts %s', (uri) => expect(check(uri)).toEqual({ allowRemote: false }));

  it.each([
    remote,
    'mongodb://db.example/shop',
    'mongodb://localhost,db.example/shop',
    'mongodb://10.0.0.5/shop',
    'mongodb://localhost@db.example/shop',
    'mongodb://localhost.example/shop',
    'mongodb+srv://localhost.a.b/shop',
  ])('refuses %s without the flag', (uri) => expect(() => check(uri)).toThrow('refused'));

  it.each([
    [['--allow-remote']],
    [['--database=shop']],
    [['--allow-remote', '--database=Shop']],
    [['--allow-remote', '--database=']],
    [['--allow-remote', '--database=sho']],
  ])('refuses a remote database with only %j', (args) =>
    expect(() => check(remote, ...args)).toThrow('refused'));

  it('needs the URI itself to name the database', () => {
    expect(() => check('mongodb://db.example/', '--allow-remote', '--database=test')).toThrow('refused');
  });

  it('accepts the flag with the exact name', () => {
    expect(check(remote, '--allow-remote', '--database=shop')).toEqual({ allowRemote: true });
  });

  it('refuses production whatever is passed', () => {
    for (const uri of [remote, 'mongodb://localhost/shop']) {
      expect(() =>
        checkSeedTarget('production', uri, ['--allow-remote', '--database=shop']),
      ).toThrow('production');
    }
  });

  it.each([remote, 'mongodb://user:hunter2@canary.example:bad:port/x'])(
    'never repeats the host or credentials of %s',
    (uri) => {
      const error = (() => {
        try {
          return check(uri);
        } catch (err) {
          return err;
        }
      })();
      expect(error).toBeInstanceOf(Error);
      expect(String(error)).not.toMatch(/hunter2|canary/);
    },
  );

  it('accepts a local replica set after connecting', async () => {
    await checkConnectedHosts(database.current().connection, { allowRemote: false });
  });
});

describe('seed', () => {
  it('adds a catalogue once, and leaves edits alone', async () => {
    const first = await seedCatalogue('test');
    expect(first.created).toBeGreaterThan(60);
    await ProductModel.updateOne({ sku: 'SAMPLE-005' }, { name: 'Edited' });
    expect(await seedCatalogue('test')).toEqual({ created: 0 });
    expect((await ProductModel.findOne({ sku: 'SAMPLE-005' }))?.name).toBe('Edited');
    const largest = await VariantModel.aggregate<{ n: number }>([
      { $group: { _id: '$product', n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 1 },
    ]);
    expect(largest[0]?.n).toBe(55);
    const res = await request(app).get('/api/v1/products');
    expect(res.body).toMatchObject({ total: 58 });
  });

  it('refuses production', async () => {
    await expect(seedCatalogue('production')).rejects.toThrow('production');
    expect(await ProductModel.countDocuments()).toBe(0);
  });
});

describe('first administrator', () => {
  const env = {
    ADMIN_NAME: 'Owner',
    ADMIN_EMAIL: 'Owner@Example.com',
    ADMIN_PASSWORD: 'a long password',
  };

  it('is created once, with a hashed password that queries do not return', async () => {
    await createFirstAdmin(env);
    const admin = await AdminModel.findOne().lean();
    expect(admin).toMatchObject({ email: 'owner@example.com', role: 'super-admin' });
    expect(admin).not.toHaveProperty('passwordHash');
    const { passwordHash = '' } = (await AdminModel.findOne().select('+passwordHash').lean()) ?? {};
    expect(passwordHash).not.toContain(env.ADMIN_PASSWORD);
    expect(await verifyPassword(env.ADMIN_PASSWORD, passwordHash)).toBe(true);
    expect(await verifyPassword('wrong', passwordHash)).toBe(false);
    await expect(
      createFirstAdmin({ ...env, ADMIN_EMAIL: 'other@example.com' }),
    ).rejects.toMatchObject({ code: 'ADMIN_EXISTS' });
    expect(await AdminModel.countDocuments()).toBe(1);
  });

  it.each([{ ADMIN_PASSWORD: 'short' }, { ADMIN_EMAIL: 'nope' }, { ADMIN_NAME: undefined }, { ADMIN_NAME: 'a\0b' }])(
    'rejects %j',
    async (bad) => {
      await expect(createFirstAdmin({ ...env, ...bad })).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
    },
  );

  it('salts each hash and rejects malformed ones', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
    expect(await verifyPassword('same', 'plain')).toBe(false);
  });
});

describe('settings', () => {
  it.each([
    { tagline: 'a\0b' },
    { tagline: 'a\nb' },
    { description: 'a\0b' },
    { searchHints: ['a\0'] },
    { contact: { phone: '1\0' } },
    { contact: { address: 'a\x1fb' } },
    { social: { instagram: 'https://example.com/\0' } },
  ])('rejects control characters in %j', async (input) => {
    await expect(saveSettings(input)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('keeps lines in the description and address', async () => {
    await saveSettings({ description: 'One\nTwo', contact: { address: 'Street\nCity' } });
    const res = await request(app).get('/api/v1/settings/public').expect(200);
    expect(res.body).toMatchObject({ description: 'One\nTwo', contact: { address: 'Street\nCity' } });
  });

  it('has empty public defaults', async () => {
    const res = await request(app).get('/api/v1/settings/public').expect(200);
    expect(res.body).toEqual({
      tagline: '',
      description: '',
      searchHints: [],
      contact: { email: '', phone: '', address: '' },
      social: { instagram: '', youtube: '', whatsapp: '' },
      logo: null,
      footerLogo: null,
      favicon: null,
    });
  });

  it('publishes saved values and nothing else', async () => {
    await saveSettings({ tagline: 'Hello' });
    const stored = database.current().connection.collection('settings');
    expect((await stored.updateOne({}, { $set: { secret: 's3cret' } })).matchedCount).toBe(1);
    const res = await request(app).get('/api/v1/settings/public').expect(200);
    expect(res.body).toMatchObject({ tagline: 'Hello' });
    expect(res.text).not.toContain('s3cret');
  });

  it.each(['javascript:alert(1)', 'http://insecure.example', '//x.example'])(
    'rejects the link %s',
    async (instagram) => {
      await expect(saveSettings({ social: { instagram } })).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
    },
  );
});

it('tests cannot connect to another computer', () => {
  expect(() => net.connect(27017, '192.0.2.1')).toThrow('another computer');
});
