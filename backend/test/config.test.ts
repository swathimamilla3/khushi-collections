import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config/config.js';

const production = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://db.example/store',
  PUBLIC_URL: 'https://store.example',
  STORE_NAME: 'Test Store',
  STORE_CURRENCY: 'EUR',
};

function failure(env: Record<string, string | undefined>, args: string[] = []): ConfigError {
  try {
    loadConfig(env, args);
  } catch (err) {
    if (err instanceof ConfigError) return err;
    throw err;
  }
  throw new Error('expected loadConfig to fail');
}

describe('loadConfig', () => {
  it('needs no variables in development', () => {
    const config = loadConfig({});
    expect(config.env).toBe('development');
    expect(config.store.name).toBe('Khushi Collections');
    expect(config.mongodbUri).toBeUndefined();
    expect(config.host).toBe('127.0.0.1');
  });

  it('accepts a complete production environment', () => {
    expect(loadConfig(production).store).toEqual({ name: 'Test Store', currency: 'EUR' });
  });

  it.each(['MONGODB_URI', 'PUBLIC_URL', 'STORE_NAME', 'STORE_CURRENCY'])(
    'names %s when it is missing or blank in production',
    (name) => {
      expect(failure({ ...production, [name]: undefined }).message).toContain(name);
      expect(failure({ ...production, [name]: '  ' }).message).toContain(name);
    },
  );

  it('reports every problem at once', () => {
    expect(failure({ NODE_ENV: 'production', PORT: 'abc' }).problems).toHaveLength(5);
  });

  it('does not repeat an invalid value, which may be a secret', () => {
    const { message } = failure({ MONGODB_URI: 'user:hunter2@host' });
    expect(message).toContain('MONGODB_URI');
    expect(message).not.toContain('hunter2');
  });

  it.each([
    ['PORT', '70000'],
    ['PORT', '-1'],
    ['STORE_CURRENCY', 'usd'],
    ['PUBLIC_URL', 'javascript:alert(1)'],
    ['TRUST_PROXY', 'true'],
    ['TRUST_PROXY', '10.0.0.0/99'],
    ['NODE_ENV', 'prod'],
  ])('rejects %s=%s', (name, value) => {
    expect(failure({ [name]: value }).message).toContain(name);
  });

  it.each([
    ['false', false],
    ['1', 1],
    ['loopback, 10.0.0.0/8', ['loopback', '10.0.0.0/8']],
  ])('parses TRUST_PROXY=%s', (value, expected) => {
    expect(loadConfig({ TRUST_PROXY: value }).trustProxy).toEqual(expected);
  });

  const firebase = {
    FIREBASE_PROJECT_ID: 'my-project', FIREBASE_API_KEY: 'k', FIREBASE_AUTH_DOMAIN: 'my.example', FIREBASE_APP_ID: 'a',
  };
  const smtp = { SMTP_URL: 'smtps://u:s3cret@mail.example', EMAIL_FROM: 'store@example.com' };

  it('uses mocks in development, and nothing in production, without keys', () => {
    expect([loadConfig({}).otp.provider, loadConfig({}).email.provider]).toEqual(['mock', 'mock']);
    const live = loadConfig(production);
    expect([live.otp.provider, live.email.provider]).toEqual(['none', 'none']);
  });

  it('uses the real adapters when their keys are set', () => {
    const live = loadConfig({ ...production, ...firebase, ...smtp });
    expect([live.otp.provider, live.email.provider]).toEqual(['firebase', 'smtp']);
  });

  it.each(['OTP_PROVIDER', 'EMAIL_PROVIDER'])('refuses %s=mock in production', (name) => {
    expect(failure({ ...production, [name]: 'mock' }).message).toContain(`${name}=mock is not allowed`);
  });

  it('names keys missing from an incomplete set', () => {
    expect(failure({ ...firebase, FIREBASE_APP_ID: '' }).message).toContain('FIREBASE_APP_ID');
    const { message } = failure({ ...smtp, EMAIL_FROM: '' });
    expect(message).toContain('EMAIL_FROM');
    expect(message).not.toContain('s3cret');
  });

  it('ignores MONGODB_URI with the memory database flag', () => {
    const env = { MONGODB_URI: 'mongodb://db.example/store' };
    expect(loadConfig(env).mongodbUri).toBe(env.MONGODB_URI);
    expect(loadConfig(env, ['--memory-db']).mongodbUri).toBeUndefined();
  });

  it('refuses the memory database flag in production', () => {
    expect(failure(production, ['--memory-db']).message).toContain('not allowed in production');
  });

  it('lists every variable it reads in .env.example', () => {
    const source = readFileSync(new URL('../src/config/config.ts', import.meta.url), 'utf8');
    const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
    const names = [...source.matchAll(/^ {2}([A-Z_]+):/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) expect(example).toMatch(new RegExp(`^(# )?${name}=`, 'm'));
  });
});
