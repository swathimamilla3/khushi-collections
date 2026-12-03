import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { assertBuilt } from '../src/http/frontend.js';
import { testApp } from './helpers.js';

const root = mkdtempSync(path.join(tmpdir(), 'frontend-test-'));
const build = (name: string) => {
  const dir = path.join(root, name);
  mkdirSync(path.join(dir, 'assets'), { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), `<p>${name}</p>`);
  writeFileSync(path.join(dir, 'assets', 'app-abc123.js'), `"${name}"`);
  return dir;
};
const frontend = { website: build('website'), admin: build('admin') };
const app = testApp({}, { frontend });
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('serving the built apps', () => {
  it.each([
    ['/', 'website'],
    ['/index.html', 'website'],
    ['/any/client/route', 'website'],
    ['/administrator', 'website'],
    ['/apiary', 'website'],
    ['/admin', 'admin'],
    ['/admin/', 'admin'],
    ['/admin/any/route', 'admin'],
  ])('%s loads the %s app uncached', async (url, name) => {
    const res = await request(app).get(url).expect(200);
    expect(res.text).toBe(`<p>${name}</p>`);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it.each(['/assets/app-abc123.js', '/admin/assets/app-abc123.js'])('caches %s', async (url) => {
    const res = await request(app).get(url).expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it.each(['/assets/old-999.js', '/admin/assets/old-999.js', '/api/v1/nope'])(
    'answers a missing %s with a JSON 404',
    async (url) => {
      const res = await request(app).get(url).expect(404);
      expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
    },
  );

  it('rejects non-GET requests to client routes', async () => {
    await request(app).post('/any/client/route').expect(404);
  });

  it('refuses to start when a build is missing', () => {
    expect(() => assertBuilt(frontend)).not.toThrow();
    expect(() => assertBuilt({ ...frontend, admin: path.join(root, 'none') })).toThrow('admin');
  });
});
