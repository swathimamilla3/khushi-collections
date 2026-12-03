/**
 * The router remembers scroll positions by the key of the history entry. Entries it did not create itself
 * (a full page load, a plain "#" link) have none and would all share one remembered position.
 */
export function keyHistoryEntry() {
  const state: unknown = window.history.state;
  const current = typeof state === 'object' && state !== null ? state : {};
  if ('key' in current) return;
  window.history.replaceState({ ...current, key: Math.random().toString(36).slice(2, 10) }, '');
}

/** Must be called before the router is created, so that its listener runs first. */
export function keyHistoryEntries() {
  keyHistoryEntry();
  window.addEventListener('popstate', keyHistoryEntry);
}

const HOLD_MS = 3000;

/**
 * After a reload the router restores the position while the page is still a short loading state. Keeps that
 * position while the content arrives, until the visitor does anything, the entry changes, or time is up.
 */
export function holdRestoredScroll() {
  const key = entryKey();
  const target = savedPosition(key);
  if (!target) return;
  const observer = new ResizeObserver(() => {
    if (entryKey() !== key) stop();
    else window.scrollTo({ top: target, behavior: 'instant' });
  });
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const name of events) window.removeEventListener(name, stop, true);
  };
  const timer = setTimeout(stop, HOLD_MS);
  for (const name of events) window.addEventListener(name, stop, { capture: true, passive: true });
  observer.observe(document.body);
}

function entryKey(): string | null {
  const state: unknown = window.history.state;
  return typeof state === 'object' && state !== null && 'key' in state && typeof state.key === 'string' ? state.key : null;
}

/** Reads what the router's ScrollRestoration wrote when the page was left. */
function savedPosition(key: string | null): number | null {
  try {
    const all: unknown = JSON.parse(sessionStorage.getItem('react-router-scroll-positions') ?? '');
    if (key === null || typeof all !== 'object' || all === null) return null;
    const found: unknown = Object.entries(all).find(([name]) => name === key)?.[1];
    return typeof found === 'number' ? found : null;
  } catch {
    return null;
  }
}
