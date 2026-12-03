import { ensureIndexes } from '../database/indexes.js';
import { createFirstAdmin } from '../modules/admins/admin.js';
import { runCommand } from './run.js';

await runCommand(
  () => undefined,
  async ({ variables }) => {
    await ensureIndexes();
    await createFirstAdmin(variables);
    return 'The first administrator was created. Remove ADMIN_PASSWORD from the environment now.';
  },
);
