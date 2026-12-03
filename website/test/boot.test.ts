import { expect, it, vi } from 'vitest';
import { apiRequest } from '@shared/api/client';

it('uses each answer in the page once and then asks', async () => {
  document.body.innerHTML = '<script id="boot" type="application/json">{"/home":{"from":"page"}}</script>';
  const fetched = vi.fn(() => Promise.resolve(new Response('{"from":"server"}')));
  vi.stubGlobal('fetch', fetched);
  const ask = (path: string, method: 'GET' | 'POST' = 'GET') => apiRequest(path, (data) => data, { method });
  expect(await ask('/other')).toEqual({ from: 'server' });
  expect(await ask('/home', 'POST')).toEqual({ from: 'server' });
  expect(fetched).toHaveBeenCalledTimes(2);
  expect(await ask('/home')).toEqual({ from: 'page' });
  expect(fetched).toHaveBeenCalledTimes(2);
  expect(await ask('/home')).toEqual({ from: 'server' });
  expect(document.getElementById('boot')).toBeNull();
});
