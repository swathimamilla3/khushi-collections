/** A value kept in local storage, shared between components and browser tabs. */
export interface Stored<T> {
  get: () => T;
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createStored<T>(key: string, parse: (data: unknown) => T): Stored<T> {
  const listeners = new Set<() => void>();
  let cached: { raw: string | null; value: T } | undefined;
  // Used when storage is blocked or full, so the page still works.
  let memory: string | null = null;
  let useMemory = false;

  const read = (): string | null => {
    if (useMemory) return memory;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memory;
    }
  };

  const decode = (raw: string | null): T => {
    try {
      return parse(raw === null ? null : JSON.parse(raw));
    } catch {
      return parse(null);
    }
  };

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) notify();
  };

  return {
    get() {
      const raw = read();
      if (!cached || cached.raw !== raw) cached = { raw, value: decode(raw) };
      return cached.value;
    },
    set(value) {
      memory = JSON.stringify(value);
      try {
        window.localStorage.setItem(key, memory);
        useMemory = false;
      } catch {
        useMemory = true;
      }
      notify();
    },
    subscribe(listener) {
      if (listeners.size === 0) window.addEventListener('storage', onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) window.removeEventListener('storage', onStorage);
      };
    },
  };
}
