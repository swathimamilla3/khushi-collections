/**
 * Reverts the "Kanchipuram soft silk Saree" test price (set to ₹1 for live payment
 * testing) back to its real price: product price ₹599 / mrp ₹630, every variant ₹599.
 *
 *   fix-test-price            Dry run: show current values. No writes.
 *   fix-test-price --apply    Restore the real price.
 *
 * Safe to run more than once (idempotent).
 */
import { ProductModel, VariantModel } from '../modules/catalogue/product.model.js';
import { runCommand } from './run.js';

const SLUG = 'kanchipuram-soft-silk-saree';
const PRICE = 59900; // ₹599
const MRP = 63000; // ₹630
const rupees = (p: number) => `₹${(p / 100).toLocaleString('en-IN')}`;

await runCommand(
  (_env, _uri, args) => ({ apply: args.includes('--apply') }),
  async (_ctx, { apply }) => {
    const product = await ProductModel.findOne({ slug: SLUG }, '_id name price mrp revision').lean();
    if (!product) return `No product found with slug ${SLUG}. Nothing to do.`;
    const variants = await VariantModel.find({ product: product._id }, '_id sku price mrp').lean();

    const lines = [
      `Product: ${product.name} (${SLUG})`,
      `  current price ${rupees(product.price)} / mrp ${rupees(product.mrp)}  →  ${rupees(PRICE)} / ${rupees(MRP)}`,
      ...variants.map((v) => `  variant ${v.sku}: ${rupees(v.price)}  →  ${rupees(PRICE)}`),
    ];

    if (!apply) {
      lines.push('', 'DRY RUN — no changes written. Re-run with --apply to restore the price.');
      return lines.join('\n');
    }

    await ProductModel.updateOne({ _id: product._id }, { $set: { price: PRICE, mrp: MRP }, $inc: { revision: 1 } });
    // Set every variant to the real price; mrp to ₹630 so price never exceeds mrp.
    await VariantModel.updateMany({ product: product._id }, { $set: { price: PRICE, mrp: MRP } });

    lines.push('', `APPLIED — ${product.name} restored to ${rupees(PRICE)} (mrp ${rupees(MRP)}), ${variants.length} variant(s) updated.`);
    return lines.join('\n');
  },
);
