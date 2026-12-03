import { ensureIndexes } from '../database/indexes.js';
import { checkConnectedHosts, checkSeedTarget } from '../seed/guard.js';
import { seedCatalogue } from '../seed/seed.js';
import { runCommand } from './run.js';

await runCommand(checkSeedTarget, async ({ env, database }, target) => {
  await checkConnectedHosts(database.connection, target);
  await ensureIndexes();
  const { created } = await seedCatalogue(env);
  return `Seeding finished: ${created} records created`;
});
