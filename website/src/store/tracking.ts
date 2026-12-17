const STORAGE_KEY = 'kc_ref';
const COOKIE_NAME = 'kc_ref';
const CODE_RE = /^[A-Za-z0-9_-]{4,32}$/;

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return trimmed.slice(prefix.length);
      }
    }
  }
  return null;
}

function validCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return CODE_RE.test(trimmed) ? trimmed : null;
}

/**
 * Captures a first-party tracking reference from `?utm_content=<code>` or cookie `kc_ref`
 * and persists it to `localStorage.kc_ref`. Safe to call on every navigation.
 */
export function captureTrackingRef(search?: string): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(search ?? window.location.search);
  const fromQuery = validCode(params.get('utm_content'));
  const fromCookie = validCode(readCookie(COOKIE_NAME));
  const code = fromQuery ?? fromCookie;
  if (code) {
    try {
      window.localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Private browsing or storage quota disabled — cookie fallback still works.
    }
  }
  return code;
}

/** Returns the persisted tracking reference code, if any. */
export function getTrackingRef(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const stored = validCode(window.localStorage.getItem(STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // Ignore storage access failures.
  }
  return validCode(readCookie(COOKIE_NAME)) ?? undefined;
}
