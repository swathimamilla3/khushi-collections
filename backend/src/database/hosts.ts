import { ConnectionString } from 'mongodb-connection-string-url';

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Accepts "host" or "host:port". */
export function isLocalHost(host: string): boolean {
  return LOCAL.has(host.replace(/:\d+$/, '').toLowerCase()) || LOCAL.has(host.toLowerCase());
}

export interface DatabaseTarget {
  local: boolean;
  /** Undefined when the URI does not name a database. */
  name: string | undefined;
}

/** Never throws the URI: it can hold credentials. */
export function describeTarget(uri: string): DatabaseTarget {
  try {
    const parsed = new ConnectionString(uri);
    return {
      // An SRV name resolves to other hosts, so it is never treated as local.
      local: !parsed.isSRV && parsed.hosts.every(isLocalHost),
      name: decodeURIComponent(parsed.pathname.replace(/^\//, '')) || undefined,
    };
  } catch {
    throw new Error('MONGODB_URI could not be parsed');
  }
}
