import path from 'node:path';
import { backup } from '../launch/backup.js';
import { runCommand, typedPath } from './run.js';

await runCommand(
  (_env, _uri, args) => {
    const folder = args.find((arg) => !arg.startsWith('--'));
    if (!folder) throw new Error('Usage: npm run backup -- <folder for backups>');
    return folder;
  },
  async ({ database }, folder) => {
    const now = new Date();
    const into = path.join(typedPath(folder), now.toISOString().replaceAll(':', '-'));
    const { collections } = await backup(database.connection, into, now);
    const documents = collections.reduce((sum, c) => sum + c.documents, 0);
    return `${documents} documents of ${collections.length} collections are in ${into}\nIt holds personal data: keep it where only you can read it.`;
  },
);
