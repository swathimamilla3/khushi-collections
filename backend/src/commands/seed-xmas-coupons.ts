/**
 * Ensures the festive "gift drop" coupons exist so the codes the Christmas gift
 * widget reveals actually work at checkout. Secret (not listed), percentage off,
 * with a minimum order and an end date. Idempotent: existing codes are left as-is.
 *
 *   seed-xmas-coupons           Dry run: show what WOULD be created. No writes.
 *   seed-xmas-coupons --apply   Create the missing coupons.
 *
 * Discounts are real money off on the LIVE store — review the table before --apply.
 */
import { CouponModel } from '../modules/coupons/coupon.model.js';
import { createCoupon } from '../modules/coupons/coupon.service.js';
import { runCommand } from './run.js';

const ENDS_AT = '2027-01-06T23:59:59+05:30'; // end of the festive window (Twelfth Night)

/** pct: whole percent. min: rupees. maxUses: null = unlimited. */
const GIFTS = [
  { code: 'XMAS10', pct: 10, min: 0, maxUses: null },
  { code: 'XMAS15', pct: 15, min: 999, maxUses: null },
  { code: 'XMAS20', pct: 20, min: 1499, maxUses: 500 },
  { code: 'XMAS25', pct: 25, min: 1999, maxUses: 300 },
  { code: 'XMAS50', pct: 50, min: 2999, maxUses: 100 },
] as const;

await runCommand(
  (_env, _uri, args) => ({ apply: args.includes('--apply') }),
  async (_ctx, { apply }) => {
    const startsAt = new Date().toISOString();
    const lines: string[] = [
      `Festive gift coupons (ends ${ENDS_AT}):`,
      ...GIFTS.map(
        (g) =>
          `  ${g.code}: ${g.pct}% off` +
          (g.min > 0 ? `, min order ₹${g.min.toLocaleString('en-IN')}` : ', no minimum') +
          (g.maxUses ? `, max ${g.maxUses} uses` : ', unlimited'),
      ),
      '',
    ];

    let created = 0;
    let skipped = 0;
    for (const g of GIFTS) {
      const existing = await CouponModel.findOne({ code: g.code }, '_id').lean();
      if (existing) {
        skipped++;
        lines.push(`  • ${g.code} already exists — left unchanged`);
        continue;
      }
      if (!apply) {
        lines.push(`  • ${g.code} would be created`);
        continue;
      }
      await createCoupon({
        code: g.code,
        description: `Christmas gift drop — ${g.pct}% off`,
        kind: 'percentage',
        value: g.pct * 100, // hundredths of a percent
        minOrder: g.min * 100, // paise
        maxUses: g.maxUses,
        startsAt,
        endsAt: ENDS_AT,
        active: true,
        audience: 'regular',
        listed: false, // secret: redeemable, but not shown in the public coupon list
      });
      created++;
      lines.push(`  • ${g.code} created`);
    }

    lines.push('');
    lines.push(apply ? `APPLIED — created ${created}, already existed ${skipped}.` : 'DRY RUN — no changes. Re-run with --apply to create the missing coupons.');
    return lines.join('\n');
  },
);
