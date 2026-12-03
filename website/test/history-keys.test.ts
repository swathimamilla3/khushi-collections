import { createBrowserRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { holdRestoredScroll, keyHistoryEntries, keyHistoryEntry } from '../src/shared/history-keys';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const key = () => (window.history.state as { key?: string } | null)?.key;
const fullLoad = () => {
  window.history.pushState(null, '');
  keyHistoryEntry();
  return key();
};

it('gives every full load its own key and keeps it on reload', () => {
  const first = fullLoad();
  keyHistoryEntry();
  expect(key()).toBe(first);
  expect(fullLoad()).not.toBe(first);
});

it('keeps the key and state written by the router', () => {
  window.history.replaceState({ usr: 1, key: 'abc', idx: 3 }, '');
  keyHistoryEntry();
  expect(window.history.state).toEqual({ usr: 1, key: 'abc', idx: 3 });
});

it('is the key the router uses, for loads and for plain # links', async () => {
  window.history.pushState(null, '', '/');
  keyHistoryEntries();
  const router = createBrowserRouter([{ path: '*' }]);
  const loaded = router.state.location.key;
  expect(loaded).toBe(key());
  expect(loaded).not.toBe('default');

  window.history.pushState(null, '', '#main');
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  await new Promise((r) => setTimeout(r));
  expect(router.state.location.hash).toBe('#main');
  expect(router.state.location.key).not.toBe('default');
  expect(router.state.location.key).not.toBe(loaded);
  router.dispose();
});

function hold(saved: string) {
  let resized = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  window.history.replaceState({ key: 'here' }, '');
  sessionStorage.setItem('react-router-scroll-positions', saved);
  holdRestoredScroll();
  return { resize: () => resized(), scrollTo, disconnect };
}

it('holds the position of a reloaded entry until the visitor acts', () => {
  const { resize, scrollTo, disconnect } = hold('{"here":700,"default":1500}');
  resize();
  expect(scrollTo).toHaveBeenCalledWith({ top: 700, behavior: 'instant' });
  window.dispatchEvent(new Event('wheel'));
  expect(disconnect).toHaveBeenCalled();
});

it('stops holding when the entry changes', () => {
  const { resize, scrollTo, disconnect } = hold('{"here":700}');
  window.history.replaceState({ key: 'elsewhere' }, '');
  resize();
  expect(scrollTo).not.toHaveBeenCalled();
  expect(disconnect).toHaveBeenCalled();
});

it.each(['{"default":1500}', '{"here":"x"}', 'null', 'broken'])('never scrolls a fresh load with %s', (saved) => {
  const { resize, scrollTo } = hold(saved);
  resize();
  expect(scrollTo).not.toHaveBeenCalled();
});
