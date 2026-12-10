/**
 * Creates (or ensures) the "Sri Vinayaka Collections" vendor store in our own
 * database, approved and ready to receive products. Safe to run more than once.
 *
 *   svc-store         Create or ensure the store; prints its id.
 */
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../modules/admins/password.js';
import { StoreModel } from '../modules/stores/store.model.js';
import { runCommand } from './run.js';

const STORE = {
  name: 'Sri Vinayaka Collections',
  slug: 'sri-vinayaka-collections',
  company: 'Sri Vinayaka Collections',
  email: 'srivinayaka@vendor.khushicollections.com',
};

await runCommand(
  () => undefined,
  async () => {
    const existing = await StoreModel.findOne({ email: STORE.email }).lean();
    if (existing) {
      return `Store already exists: ${existing._id.toHexString()} (status: ${existing.status})`;
    }
    const created = await StoreModel.create({
      name: STORE.name,
      slug: STORE.slug,
      company: STORE.company,
      email: STORE.email,
      // Random password; this store is managed through the admin panel.
      passwordHash: await hashPassword(randomBytes(24).toString('base64')),
      status: 'approved',
    });
    return `Store created: ${created._id.toHexString()} (name: ${created.name}, status: ${created.status})`;
  },
);
