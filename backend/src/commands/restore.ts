import { ensureIndexes } from '../database/indexes.js';
import { checkRestoreTarget, restore } from '../launch/backup.js';
import { runCommand, typedPath } from './run.js';

await runCommand(
  (_env, uri, args) => checkRestoreTarget(uri, args),
  async ({ database }, { folder }) => {
    const { collections, startedAt } = await restore(database.connection, typedPath(folder));
    await ensureIndexes();
    const documents = collections.reduce((sum, c) => sum + c.documents, 0);
    return `${documents} documents of ${collections.length} collections, as they were at ${startedAt}, are restored`;
  },
);
