const KEY = 'reloaded-for-page';
const AGAIN_AFTER_MS = 60_000;

/** Whether this address was not reloaded just now. Without a memory it never is, so that nothing can go in circles. */
function firstTime(): boolean {
  const here = location.pathname + location.search;
  try {
    const [path, at] = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as unknown[];
    if (path === here && typeof at === 'number' && Math.abs(Date.now() - at) < AGAIN_AFTER_MS) return false;
    sessionStorage.setItem(KEY, JSON.stringify([here, Date.now()]));
    return sessionStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Loads the code of a page. After a new version was installed, a tab that is still open asks for files that are gone:
 * the page it goes to is then loaded anew. The page that is shown keeps what was typed until that happens.
 */
export function orReload<T>(load: () => Promise<T>, reload = () => location.reload()): () => Promise<T> {
  return async () => {
    try {
      return await load();
    } catch (error) {
      // Without a connection there is nothing to reload.
      const reachable = await fetch(location.href, { method: 'HEAD', cache: 'no-store' }).then((r) => r.status < 500, () => false);
      if (!reachable || !firstTime()) throw error;
      reload();
      // Until the browser leaves.
      return new Promise<never>(() => undefined);
    }
  };
}
