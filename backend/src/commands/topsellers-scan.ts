/**
 * READ-ONLY. Scans our catalogue for the Sri Vinayaka top-seller products so we
 * can turn them into live best-sellers under the Sri Vasavi store. Writes nothing.
 *
 *   topsellers-scan
 */
import { ProductModel } from '../modules/catalogue/product.model.js';
import { StoreModel } from '../modules/stores/store.model.js';
import { runCommand } from './run.js';

const TARGETS = [
  'Pattu Half Saree',
  'Half Saree',
  'Kids Half Sarees',
  'Ajrak Sarees',
  'Kids Banaras Pattu Half Sarres',
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

await runCommand(
  () => undefined,
  async () => {
    const store = await StoreModel.findOne({
      $or: [{ slug: 'sri-vinayaka-collections' }, { email: 'srivinayaka@vendor.khushicollections.com' }],
    }).lean();
    const lines: string[] = [];
    lines.push(store ? `Store: ${store.name} (${store._id.toHexString()}, status ${store.status})` : 'Store NOT FOUND');
    const storeId = store?._id ?? null;
    const scope = storeId ? { store: storeId } : {};
    lines.push(`Products in store: ${await ProductModel.countDocuments(scope)}`);
    lines.push('');

    for (const t of TARGETS) {
      // exact (case-insensitive), then contains
      const exact = await ProductModel.find({ ...scope, name: new RegExp(`^${esc(t)}$`, 'i') })
        .select('name sku status images price mrp flags category')
        .lean();
      const contains =
        exact.length === 0
          ? await ProductModel.find({ ...scope, name: new RegExp(esc(t), 'i') })
              .select('name sku status images price')
              .limit(6)
              .lean()
          : [];
      lines.push(`» "${t}"`);
      if (exact.length) {
        for (const p of exact) {
          lines.push(
            `   EXACT ${p._id.toHexString()} | ${p.name} | sku ${p.sku} | status ${p.status} | imgs ${p.images?.length ?? 0} | ₹${(p.price / 100).toFixed(0)}/${(p.mrp / 100).toFixed(0)} | flags [${(p.flags ?? []).join(',')}]`,
          );
        }
      } else if (contains.length) {
        lines.push(`   no exact match; ${contains.length} name-contains candidates:`);
        for (const p of contains) {
          lines.push(`     - ${p._id.toHexString()} | ${p.name} | sku ${p.sku} | status ${p.status} | imgs ${p.images?.length ?? 0} | ₹${(p.price / 100).toFixed(0)}`);
        }
      } else {
        lines.push('   NO MATCH at all');
      }
      lines.push('');
    }
    return lines.join('\n');
  },
);
