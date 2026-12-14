import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { ConfigError, loadConfig } from './config/config.js';
import { readEnvironment } from './config/env-file.js';
import { createDatabase } from './database/database.js';
import { ensureIndexes } from './database/indexes.js';
import { startMemoryDatabase } from './database/memory-server.js';
import { assertBuilt, defaultBuilds } from './http/frontend.js';
import { createLogger } from './logger.js';
import { createFirstAdmin } from './modules/admins/admin.js';
import { createMailer } from './modules/email/mailer.js';
import { createStorage } from './modules/media/storage.js';
import { startJobs } from './modules/orders/jobs.js';
import { createGateway } from './modules/payments/create.js';
import { seedCatalogue } from './seed/seed.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function main(): Promise<void> {
  const config = loadConfig(readEnvironment(), process.argv.slice(2));
  const logger = createLogger(config.logLevel);
  if (config.isProduction) assertBuilt(defaultBuilds);

  // loadConfig guarantees a URI in production, so this branch is development/test only.
  const memory = config.mongodbUri ? undefined : await startMemoryDatabase(logger);
  // Only the kind is logged: the URI holds the host and credentials.
  logger.info({ database: memory ? 'in-memory' : 'external' }, 'database selected');
  const uri = config.mongodbUri ?? memory?.uri;
  if (!uri) throw new Error('MONGODB_URI is required');

  const database = createDatabase(uri, logger);
  // Shared with the jobs.
  const gateway = createGateway(config);
  const mailer = createMailer(config, logger);
  const storage = createStorage(config, logger);
  const app = createApp({
    config,
    logger,
    database,
    gateway,
    mailer,
    storage,
    ...(config.isProduction ? { frontend: defaultBuilds } : {}),
  });
  const server = createServer(app);

  const background: { jobs?: ReturnType<typeof startJobs> } = {};
  let stopping = false;
  const shutdown = async (reason: string, exitCode: number) => {
    if (stopping) return;
    stopping = true;
    logger.info({ reason }, 'shutting down');
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    try {
      if (server.listening) {
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeIdleConnections();
        });
      }
      await background.jobs?.stop();
      await database.close();
      await memory?.stop();
      process.exit(exitCode);
    } catch (err) {
      logger.error({ err }, 'shutdown failed');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT', 0));
  process.on('SIGTERM', () => void shutdown('SIGTERM', 0));
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'uncaught exception');
    void shutdown('uncaughtException', 1);
  });
  process.on('unhandledRejection', (err) => {
    logger.fatal({ err }, 'unhandled rejection');
    void shutdown('unhandledRejection', 1);
  });

  server.on('error', (err) => {
    logger.fatal({ err }, 'server could not listen');
    void shutdown('listen error', 1);
  });
  // Listen first: liveness works and readiness reports 503 until the database connects.
  server.listen(config.port, config.host, () => {
    logger.info({ host: config.host, port: config.port, env: config.env }, 'server listening');
  });
  await database.connect();
  if (stopping) return;
  await ensureIndexes();
  background.jobs = startJobs({ config, gateway, mailer, storage, logger });
  if (memory && config.env === 'development') {
    const { created } = await seedCatalogue(config.env);
    logger.info({ created }, 'sample catalogue added to the in-memory database');
    // Exists only in this temporary database, with a new password at every start.
    const local = { ADMIN_NAME: 'Local Admin', ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: randomBytes(9).toString('hex') };
    await createFirstAdmin(local);
    logger.warn({ email: local.ADMIN_EMAIL, localPassword: local.ADMIN_PASSWORD }, 'LOCAL admin sign-in (in-memory database only)');
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof ConfigError ? err.message : err);
  process.exit(1);
});
