import { verifyBackup } from '../launch/backup.js';
import { typedPath } from './run.js';

try {
  const folder = process.argv[2];
  if (!folder) throw new Error('Usage: npm run verify-backup -- <folder of the backup>');
  const { collections, startedAt } = await verifyBackup(typedPath(folder));
  console.log(`The backup of ${startedAt} is complete: ${collections.reduce((sum, c) => sum + c.documents, 0)} documents`);
} catch (err) {
  console.error(err instanceof Error ? err.message : 'The command failed');
  process.exitCode = 1;
}
