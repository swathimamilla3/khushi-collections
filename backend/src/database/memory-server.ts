import type { Logger } from '../logger.js';

/** Development and test only: a temporary single-node replica set. */
export async function startMemoryDatabase(logger: Logger) {
  logger.warn('MONGODB_URI is not set: starting a temporary in-memory MongoDB');
  logger.warn('the first run downloads MongoDB; data is lost when the server restarts');
  const { MongoMemoryReplSet } = await import('mongodb-memory-server-core');
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  return {
    uri: replSet.getUri('store'),
    stop: async () => {
      await replSet.stop();
    },
  };
}
