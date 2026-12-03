import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import { createDatabase, type Database } from '../src/database/database.js';
import { describeTarget } from '../src/database/hosts.js';
import { ensureIndexes } from '../src/database/indexes.js';
import { logger } from './helpers.js';

/** Connects a test file to its own local database, emptied before each test. */
export function useDatabase(name: string): { current: () => Database } {
  let database: Database | undefined;
  const current = () => {
    if (!database) throw new Error('The test database is not connected');
    return database;
  };
  beforeAll(async () => {
    const uri = new URL(inject('mongoUri'));
    uri.pathname = `/${name}`;
    if (!describeTarget(uri.href).local) throw new Error('Tests need a local database');
    database = createDatabase(uri.href, logger);
    await database.connect();
    await ensureIndexes();
  });
  beforeEach(async () => {
    const collections = (await current().connection.db?.collections()) ?? [];
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });
  afterAll(() => database?.close());
  return { current };
}
