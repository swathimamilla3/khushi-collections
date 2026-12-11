/**
 * Sets ALL catalogue flags (festive, trending, bestseller, new-arrival,
 * weekend-sale, regular) on every product that has at least one image, so each
 * homepage rail is populated. Products without an image are left untouched.
 *
 *   flag-imaged-products            Dry run: report what WOULD change. No writes.
 *   flag-imaged-products --apply    Actually set the flags.
 *   flag-imaged-products --store=<id> [--apply]   Limit to one store.
 *
 * Safe to run more than once (idempotent: it only writes rows whose flags differ).
 */
import { Types } from 'mongoose';
import { FLAGS, ProductModel } from '../modules/catalogue/product.model.js';
import { runCommand } from './run.js';

const ALL_FLAGS = [...FLAGS];

await runCommand(
  (_env, _uri, args) => {
    const apply = args.includes('--apply');
    const storeArg = args.find((a) => a.startsWith('--store='))?.slice('--store='.length);
    if (storeArg && !Types.ObjectId.isValid(storeArg)) throw new Error(`Invalid --store id: ${storeArg}`);
    return { apply, storeId: storeArg ?? null };
  },
  async (_ctx, { apply, storeId }) => {
    const match: Record<string, unknown> = { 'images.0': { $exists: true } };
    if (storeId) match.store = new Types.ObjectId(storeId);

    const withImages = await ProductModel.countDocuments(match);
    const totalProducts = await ProductModel.countDocuments(storeId ? { store: new Types.ObjectId(storeId) } : {});

    // How many already have every flag (so a dry run shows the real work left).
    const alreadyAll = await ProductModel.countDocuments({ ...match, flags: { $all: ALL_FLAGS, $size: ALL_FLAGS.length } });
    const toChange = withImages - alreadyAll;

    const lines = [
      `Scope: ${storeId ? `store ${storeId}` : 'all stores'}`,
      `Total products: ${totalProducts}`,
      `Products with an image: ${withImages}`,
      `Already have all ${ALL_FLAGS.length} flags: ${alreadyAll}`,
      `Would be updated: ${toChange}`,
    ];

    if (!apply) {
      lines.push('', 'DRY RUN — no changes written. Re-run with --apply to set the flags.');
      return lines.join('\n');
    }

    // Only touch rows whose flags are not already the full set, and bump revision.
    const result = await ProductModel.updateMany(
      { ...match, $nor: [{ flags: { $all: ALL_FLAGS, $size: ALL_FLAGS.length } }] },
      { $set: { flags: ALL_FLAGS }, $inc: { revision: 1 } },
    );

    lines.push('', `APPLIED — matched ${result.matchedCount}, modified ${result.modifiedCount}.`);
    return lines.join('\n');
  },
);
