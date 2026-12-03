import { setTimeout as delay } from 'node:timers/promises';
import mongoose from 'mongoose';
import type { Logger } from '../logger.js';

const PING_TIMEOUT_MS = 2_000;
const MAX_RETRY_MS = 15_000;

export interface Database {
  readonly connection: mongoose.Connection;
  /** Keeps trying until connected or closed. */
  connect(): Promise<void>;
  /** For one-off commands: fails instead of retrying. */
  connectOnce(): Promise<void>;
  isReady(): Promise<boolean>;
  close(): Promise<void>;
}

/** Driver messages can contain host names, so only the error type and code are logged. */
function errorReason(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown';
  const code = 'code' in err ? err.code : undefined;
  return typeof code === 'string' || typeof code === 'number' ? `${err.name} (${code})` : err.name;
}

const OPTIONS = {
  serverSelectionTimeoutMS: 5_000,
  // Indexes are created explicitly after connecting, see indexes.ts.
  autoIndex: false,
  autoCreate: false,
};

export function createDatabase(uri: string, logger: Logger): Database {
  mongoose.set('bufferCommands', false); // fail fast while disconnected
  mongoose.set('strictQuery', true);
  const connection = mongoose.connection;
  const abort = new AbortController();
  let pendingPing: Promise<boolean> | undefined;

  const onDisconnected = () => logger.warn('database disconnected');
  const onConnected = () => logger.info('database connected');
  const onError = (err: Error) => logger.error({ reason: errorReason(err) }, 'database error');
  connection.on('disconnected', onDisconnected);
  connection.on('connected', onConnected);
  connection.on('error', onError);

  async function ping(): Promise<boolean> {
    const db = connection.db;
    if (!db) return false;
    const timeout = new AbortController();
    try {
      return await Promise.race([
        db
          .admin()
          .ping()
          .then(() => true)
          .catch(() => false),
        delay(PING_TIMEOUT_MS, false, { signal: timeout.signal }).catch(() => false),
      ]);
    } finally {
      timeout.abort();
    }
  }

  return {
    connection,

    async connect() {
      for (let attempt = 1; !abort.signal.aborted; attempt++) {
        try {
          await mongoose.connect(uri, OPTIONS);
          return;
        } catch (err) {
          if (abort.signal.aborted) return;
          const retryInMs = Math.min(1_000 * 2 ** (attempt - 1), MAX_RETRY_MS);
          const reason = errorReason(err);
          logger.error({ attempt, retryInMs, reason }, 'database connection failed, will retry');
          await delay(retryInMs, undefined, { signal: abort.signal }).catch(() => undefined);
        }
      }
    },

    async connectOnce() {
      await mongoose.connect(uri, OPTIONS);
    },

    isReady() {
      // Concurrent readiness requests share one ping.
      pendingPing ??= ping().finally(() => {
        pendingPing = undefined;
      });
      return pendingPing;
    },

    async close() {
      abort.abort();
      await mongoose.disconnect();
      connection.off('disconnected', onDisconnected);
      connection.off('connected', onConnected);
      connection.off('error', onError);
    },
  };
}
