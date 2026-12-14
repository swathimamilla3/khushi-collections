/**
 * Creates the Sri Vinayaka top-selling products as LIVE best-sellers under the
 * Sri Vasavi Collections store, each with its real product photo (uploaded to
 * our own media storage), priced from the source catalogue, flagged 'bestseller'
 * and set 'active'. Idempotent: skips a product whose name already exists in the
 * store.
 *
 *   seed-top-sellers            Dry run: validate everything, write nothing.
 *   seed-top-sellers --apply    Upload images and create the products.
 *   seed-top-sellers --dir=<path>   Folder holding the image files (default: scratchpad).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../config/config.js';
import { AdminModel } from '../modules/admins/admin.js';
import { createAdminProduct } from '../modules/catalogue/admin-product.service.js';
import { CategoryModel } from '../modules/catalogue/category.model.js';
import { ProductModel, SkuModel } from '../modules/catalogue/product.model.js';
import { slugFrom } from '../modules/catalogue/fields.js';
import { createLogger } from '../logger.js';
import { uploadAdminMedia } from '../modules/media/media.service.js';
import { createStorage } from '../modules/media/storage.js';
import { StoreModel } from '../modules/stores/store.model.js';
import { runCommand } from './run.js';

const DEFAULT_DIR = 'D:/temp/claude/s/111820621083/scratchpad/topsellers';

interface Seed {
  name: string;
  file: string;
  price: number; // paise
  mrp: number; // paise
  category: string; // category name (case-insensitive)
  sku: string;
  description: string;
  unitsSold: number;
}

const SEEDS: Seed[] = [
  {
    name: 'Ajrak Sarees',
    file: '4-ajrak.webp',
    price: 69_900,
    mrp: 89_900,
    category: 'Fancy Sarees',
    sku: 'KC-TS-AJRAK-SAREES',
    description: 'Ajrak print saree with elephant motifs and mirror work — a customer favourite.',
    unitsSold: 111,
  },
  {
    name: 'Kids Half Sarees',
    file: '3b-kids-half-correct.webp',
    price: 109_900,
    mrp: 129_900,
    category: 'Kids Wear',
    sku: 'KC-TS-KIDS-HALF-SAREES',
    description: 'Festive kids half saree with embroidered border and contrast dupatta.',
    unitsSold: 139,
  },
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

await runCommand(
  (_env, _uri, args) => {
    const apply = args.includes('--apply');
    const dir = args.find((a) => a.startsWith('--dir='))?.slice('--dir='.length) ?? DEFAULT_DIR;
    return { apply, dir };
  },
  async (ctx, { apply, dir }) => {
    const lines: string[] = [];
    const config = loadConfig(ctx.variables);
    const storage = createStorage(config, createLogger('silent'));
    lines.push(`Storage: ${storage.kind} (available: ${storage.available})`);
    if (apply && !storage.available) {
      return [...lines, '', 'ABORT — image storage is not available; cannot upload. Check STORAGE_* env.'].join('\n');
    }

    const store = await StoreModel.findOne({
      $or: [{ slug: 'sri-vinayaka-collections' }, { email: 'srivinayaka@vendor.khushicollections.com' }],
    }).lean();
    if (!store) return [...lines, 'ABORT — Sri Vasavi store not found.'].join('\n');
    lines.push(`Store: ${store.name} (${store._id.toHexString()})`);

    const admin = await AdminModel.findOne({}, '_id email').lean();
    if (!admin) return [...lines, 'ABORT — no admin found for media ownership.'].join('\n');
    lines.push(`Media owner (admin): ${admin._id.toHexString()}`);
    lines.push('');

    for (const seed of SEEDS) {
      lines.push(`» ${seed.name}  (${seed.unitsSold} sold, ₹${seed.price / 100}/${seed.mrp / 100})`);

      const existing = await ProductModel.findOne({
        store: store._id,
        name: new RegExp(`^${esc(seed.name)}$`, 'i'),
      }).lean();
      if (existing) {
        lines.push(`   SKIP — already exists: ${existing._id.toHexString()} (status ${existing.status})`);
        lines.push('');
        continue;
      }

      const category = await CategoryModel.findOne({ name: new RegExp(`^${esc(seed.category)}$`, 'i') }, '_id name').lean();
      lines.push(category ? `   category: ${category.name} (${category._id.toHexString()})` : `   category: "${seed.category}" NOT FOUND — will create uncategorised`);

      const filePath = path.resolve(dir, seed.file);
      let bytes: Buffer | null = null;
      try {
        bytes = await readFile(filePath);
        lines.push(`   image file: ${seed.file} (${bytes.length} bytes) OK`);
      } catch {
        lines.push(`   image file: ${filePath} NOT FOUND — ABORT this product`);
        lines.push('');
        continue;
      }

      // Pick a free slug (slugs are unique across ALL products, not just this store).
      let slug = slugFrom(seed.name);
      for (let n = 2; await ProductModel.exists({ slug }); n += 1) slug = `${slugFrom(seed.name)}-${n}`;
      // Verify SKUs are free before we upload anything (avoids orphan images on a clash).
      const variantSku = `${seed.sku}-V1`;
      const takenSku = await SkuModel.findOne({ _id: { $in: [seed.sku, variantSku] } }, '_id').lean();
      if (takenSku) {
        lines.push(`   ABORT this product — SKU already in use: ${takenSku._id}`);
        lines.push('');
        continue;
      }
      lines.push(`   slug: ${slug}`);

      if (!apply) {
        lines.push('   DRY RUN — would upload image and create LIVE bestseller.');
        lines.push('');
        continue;
      }

      const media = await uploadAdminMedia(storage, admin._id, bytes);
      const created = await createAdminProduct(
        {
          name: seed.name,
          slug,
          sku: seed.sku,
          description: seed.description,
          category: category ? category._id.toHexString() : null,
          price: seed.price,
          mrp: seed.mrp,
          status: 'active',
          flags: ['bestseller'],
          tags: ['bestseller'],
          images: [{ url: media.url, publicId: media.publicId, alt: seed.name }],
          variants: [{ sku: variantSku, stock: 10, price: seed.price, mrp: seed.mrp }],
        },
        storage,
        undefined,
        store._id,
      );
      lines.push(`   CREATED — ${created.id} | status ${created.status} | img ${created.images.length} | flags [${created.flags.join(',')}]`);
      lines.push('');
    }

    if (!apply) lines.push('DRY RUN — no changes written. Re-run with --apply to upload images and create the products.');
    return lines.join('\n');
  },
);
