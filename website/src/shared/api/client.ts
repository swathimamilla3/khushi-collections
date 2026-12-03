export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

let csrfToken: string | null = null;

/** The token of the current session. Kept in memory only. */
export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

let boot: Map<string, unknown> | undefined;

/** What the server put into the page, so that the first screen asks for nothing. Each answer is used once. */
function takeBoot(path: string): unknown {
  if (!boot) {
    boot = new Map();
    const element = typeof document === 'undefined' ? null : document.getElementById('boot');
    try {
      const data: unknown = JSON.parse(element?.textContent ?? '{}');
      if (isRecord(data)) boot = new Map(Object.entries(data));
    } catch {
      // Asked for instead.
    }
    element?.remove();
    // What is asked for later is asked again.
    setTimeout(() => boot?.clear(), 10_000);
  }
  const data = boot.get(path);
  boot.delete(path);
  return data;
}

/** Calls the API. The response is unknown until the caller's parse function accepts it. */
export async function apiRequest<T>(
  path: string,
  parse: (data: unknown) => T,
  { method = 'GET', body, signal }: RequestOptions = {},
): Promise<T> {
  if (method === 'GET') {
    const given = takeBoot(path);
    if (given !== undefined) return parse(given);
  }
  const file = body instanceof Blob;
  const type = file ? body.type : 'application/json';
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': type }),
        ...(method === 'GET' || csrfToken === null ? {} : { 'X-CSRF-Token': csrfToken }),
      },
      ...(body === undefined ? {} : { body: file ? body : JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server');
  }

  const data: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw toApiError(response.status, data);
  return parse(data);
}

/** What to tell the user about a failed request. */
export function errorText(error: unknown): string {
  const general = 'Something went wrong. Please try again.';
  if (!(error instanceof ApiError)) return general;
  // A 503 explains what is unavailable; other server faults have nothing useful to say.
  return error.status >= 500 && error.status !== 503 ? general : error.message;
}

export const noContent = (): void => undefined;

function toApiError(status: number, data: unknown): ApiError {
  const error = isRecord(data) && isRecord(data.error) ? data.error : {};
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
  return new ApiError(
    status,
    text(error.code) ?? 'UNEXPECTED_RESPONSE',
    text(error.message) ?? 'The server returned an unexpected response',
    error.details,
    text(error.requestId),
  );
}
