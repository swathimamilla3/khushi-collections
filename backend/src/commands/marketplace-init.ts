/**
 * Prepares existing data for the marketplace: ensures a house store exists and
 * assigns every product that has no store to it. Safe to run more than once.
 *
 *   marketplace-init            Create/ensure the house store and assign orphan products.
 *   marketplace-init --dry      Report what would change. No writes.
 */
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../modules/admins/password.js';
import { ProductModel } from '../modules/catalogue/product.model.js';
import { StoreModel } from '../modules/stores/store.model.js';
import { runCommand } from './run.js';

const HOUSE = {
  name: 'Khushi Collections',
  slug: 'khushi-collections',
  email: 'house@khushicollections.com',
  company: 'Khushi Collections',
};

await runCommand(
  () => process.argv.slice(2).includes('--dry'),
  async (_ctx, dry) => {
    const orphanFilter = { $or: [{ store: null }, { store: { $exists: false } }] };
    const orphanCount = await ProductModel.countDocuments(orphanFilter);
    const existing = await StoreModel.findOne({ email: HOUSE.email }).lean();

    if (dry) {
      return (
        `House store: ${existing ? `exists (${existing._id.toHexString()})` : 'would be created'}\n` +
        `Products without a store: ${orphanCount} (would be assigned to the house store)`
      );
    }

    let houseId = existing?._id;
    if (!houseId) {
      const created = await StoreModel.create({
        name: HOUSE.name,
        slug: HOUSE.slug,
        company: HOUSE.company,
        email: HOUSE.email,
        // A random password; the owner manages this store's products through the admin panel.
        passwordHash: await hashPassword(randomBytes(24).toString('base64')),
        status: 'approved',
      });
      houseId = created._id;
    }

    const res = await ProductModel.updateMany(orphanFilter, { $set: { store: houseId } });
    return (
      `House store: ${houseId.toHexString()} (${existing ? 'existing' : 'created'})\n` +
      `Assigned ${res.modifiedCount} product(s) to the house store. ${orphanCount - res.modifiedCount} already had none left.`
    );
  },
);
