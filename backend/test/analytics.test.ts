import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('analytics');
const root = mkdtempSync(path.join(tmpdir(), 'analytics-test-'));
const build = (name: string) => {
  const dir = path.join(root, name);
  mkdirSync(path.join(dir, 'assets'), { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), `<html><head><title>x</title></head><body><p>${name}</p></body></html>`);
  return dir;
};
const frontend = { website: build('website'), admin: build('admin'), vendor: build('vendor') };
afterAll(() => rmSync(root, { recursive: true, force: true }));

const ID = 'G-ABC123XYZ9';
const TOKEN = 'abcDEF123_-verificationToken';

describe('Google Analytics 4 and Search Console', () => {
  it('adds nothing and allows no Google host when unset', async () => {
    const app = testApp({}, { frontend });
    const res = await request(app).get('/').expect(200);
    expect(res.text).not.toContain('googletagmanager');
    expect(res.text).not.toContain('google-site-verification');
    expect(res.headers['content-security-policy']).not.toContain('googletagmanager');
    await request(app).get('/analytics.js').expect(404);
  });

  it('loads GA4 from a file and allows only its hosts when the id is set', async () => {
    const app = testApp({ GA_MEASUREMENT_ID: ID, GOOGLE_SITE_VERIFICATION: TOKEN }, { frontend });
    const res = await request(app).get('/').expect(200);
    expect(res.text).toContain(`<script async src="https://www.googletagmanager.com/gtag/js?id=${ID}"></script>`);
    expect(res.text).toContain('<script src="/analytics.js"></script>');
    expect(res.text).toContain(`<meta name="google-site-verification" content="${TOKEN}">`);
    const csp = String(res.headers['content-security-policy']);
    expect(csp).toMatch(/script-src [^;]*https:\/\/www\.googletagmanager\.com/);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/\*\.google-analytics\.com/);
    const script = await request(app).get('/analytics.js').expect(200);
    expect(script.headers['content-type']).toMatch(/javascript/);
    expect(script.text).toContain(`gtag('config', "${ID}")`);
  });

  it('refuses ids that are not GA4 or verification tokens', () => {
    expect(() => loadConfig({ NODE_ENV: 'test', GA_MEASUREMENT_ID: 'UA-1234-1' })).toThrow(/GA_MEASUREMENT_ID/);
    expect(() => loadConfig({ NODE_ENV: 'test', GOOGLE_SITE_VERIFICATION: '"><script>' })).toThrow(/GOOGLE_SITE_VERIFICATION/);
  });
});
