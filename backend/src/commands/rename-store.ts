/**
 * Renames a store's display name (keeps its slug, so URLs and references are unchanged).
 *
 *   rename-store "Old Name" "New Name"            Dry run. No writes.
 *   rename-store "Old Name" "New Name" --apply    Rename it.
 */
import { StoreModel } from '../modules/stores/store.model.js';
import { runCommand } from './run.js';

await runCommand(
  (_env, _uri, args) => {
    const positional = args.filter((a) => !a.startsWith('--'));
    const [from, to] = positional;
    if (!from || !to) throw new Error('Usage: rename-store "Old Name" "New Name" [--apply]');
    return { from, to, apply: args.includes('--apply') };
  },
  async (_ctx, { from, to, apply }) => {
    const store = await StoreModel.findOne({ name: new RegExp(`^${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }, '_id name slug').lean();
    if (!store) return `No store named "${from}". Nothing to do.`;

    const lines = [`Store: "${store.name}" (slug ${store.slug})`, `  rename to: "${to}"  (slug unchanged)`];
    if (!apply) {
      lines.push('', 'DRY RUN — no changes written. Re-run with --apply to rename.');
      return lines.join('\n');
    }
    await StoreModel.updateOne({ _id: store._id }, { $set: { name: to }, $inc: { revision: 1 } });
    lines.push('', `APPLIED — renamed to "${to}".`);
    return lines.join('\n');
  },
);
