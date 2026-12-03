// Tests must never reach another computer: any such connection fails here.
import dns from 'node:dns';
import net from 'node:net';

const isLocal = (host: string) => host === 'localhost' || host === '::1' || host.startsWith('127.');

// Patched once even if this file runs again in the same worker.
const marker = Symbol.for('store.local-only');
const original = Reflect.get(net.Socket.prototype, 'connect') as (...args: unknown[]) => net.Socket;

if (!Reflect.get(original, marker)) {
  const localConnect = function connect(this: net.Socket, ...args: unknown[]): net.Socket {
    // Node passes (options, callback), (port, host, ...) or its own normalised [options].
    const first: unknown = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
    const host =
      typeof first === 'object' && first !== null && 'host' in first ? first.host : args[1];
    if (typeof host === 'string' && !isLocal(host)) {
      throw new Error('Tests must not connect to another computer');
    }
    return original.apply(this, args);
  };
  Reflect.set(localConnect, marker, true);
  Reflect.set(net.Socket.prototype, 'connect', localConnect);
  dns.promises.resolveSrv = () =>
    Promise.reject(new Error('Tests must not look up remote databases'));
}
