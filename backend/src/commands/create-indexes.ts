import { ensureIndexes, missingIndexes } from '../database/indexes.js';
import { runCommand } from './run.js';

await runCommand(
  () => undefined,
  async () => {
    await ensureIndexes();
    const missing = await missingIndexes();
    if (missing.length > 0) throw new Error(`Indexes are still missing in ${missing.join(', ')}`);
    return 'All indexes are there.';
  },
);
