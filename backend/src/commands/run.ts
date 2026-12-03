import { ConfigError, loadConfig } from '../config/config.js';
import { readEnvironment } from '../config/env-file.js';
import { createDatabase, type Database } from '../database/database.js';
import { AppError } from '../http/errors.js';
import { createLogger } from '../logger.js';

interface Context {
  env: string;
  variables: Record<string, string | undefined>;
  database: Database;
}

/** Runs a one-off command against MONGODB_URI. `before` can refuse prior to any connection. */
export async function runCommand<T>(
  before: (env: string, uri: string, args: string[]) => T,
  work: (context: Context, prepared: T) => Promise<string>,
): Promise<void> {
  let database: Database | undefined;
  try {
    const variables = readEnvironment();
    const config = loadConfig(variables);
    if (!config.mongodbUri) throw new Error('MONGODB_URI is required for this command');
    const prepared = before(config.env, config.mongodbUri, process.argv.slice(2));
    database = createDatabase(config.mongodbUri, createLogger('silent'));
    await database.connectOnce();
    console.log(await work({ env: config.env, variables, database }, prepared));
  } catch (err) {
    console.error(describe(err));
    process.exitCode = 1;
  } finally {
    await database?.close();
  }
}

function describe(err: unknown): string {
  if (err instanceof AppError) {
    return err.details ? `${err.message}: ${JSON.stringify(err.details)}` : err.message;
  }
  if (err instanceof ConfigError) return err.message;
  // Driver messages can contain host names.
  if (err instanceof Error) return /^Mongo/.test(err.name) ? `Database error: ${err.name}` : err.message;
  return 'The command failed';
}
