import { act, render, screen } from '@testing-library/react';
import { orReload } from '@shared/or-reload';
import { lazy, startTransition, Suspense, useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const gone = () => Promise.reject(new Error('gone'));
const answers = (status: number) => vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status }))));
/** Whether it failed; undefined while the browser is leaving. */
const outcome = (work: Promise<unknown>) =>
  Promise.race([work.then(() => 'loaded', () => 'failed'), new Promise((resolve) => setTimeout(() => resolve(undefined), 50))]);

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/thank-you?order=1');
  answers(200);
});

it('loads what is there without asking further', async () => {
  const reload = vi.fn();
  expect(await orReload(() => Promise.resolve(1), reload)()).toBe(1);
  expect(reload).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('reloads once, then fails, so that it never goes in circles', async () => {
  const reload = vi.fn();
  const load = orReload(gone, reload);
  expect(await outcome(load())).toBeUndefined();
  expect(reload).toHaveBeenCalledTimes(1);
  expect(await outcome(load())).toBe('failed');
  expect(reload).toHaveBeenCalledTimes(1);
});

it('reloads for another page, and for the same one later', async () => {
  const reload = vi.fn();
  const load = orReload(gone, reload);
  await outcome(load());
  window.history.replaceState(null, '', '/about');
  expect(await outcome(load())).toBeUndefined();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000);
  expect(await outcome(load())).toBeUndefined();
  expect(reload).toHaveBeenCalledTimes(3);
});

it('does not reload without a connection, with a broken server or without a memory', async () => {
  const reload = vi.fn();
  const load = orReload(gone, reload);
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))));
  expect(await outcome(load())).toBe('failed');
  answers(503);
  expect(await outcome(load())).toBe('failed');
  answers(200);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('refused');
  });
  expect(await outcome(load())).toBe('failed');
  expect(reload).not.toHaveBeenCalled();
});

it('keeps the page that is shown, with what was typed', async () => {
  const reload = vi.fn();
  const Gone = lazy(orReload(() => gone() as Promise<{ default: () => null }>, reload));
  let go = () => undefined as void;
  function App() {
    const [next, setNext] = useState(false);
    go = () => startTransition(() => setNext(true));
    return <Suspense fallback="Loading">{next ? <Gone /> : <input aria-label="Text" defaultValue="typed" />}</Suspense>;
  }
  render(<App />);
  await act(async () => {
    go();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(reload).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Text')).toHaveProperty('value', 'typed');
});
