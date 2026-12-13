/**
 * Turns the Year End Sale + signed-in member discount on or off by writing the
 * `promotions` settings the pricing engine reads. Off by default, so nothing
 * discounts until this is run; the home-page banner only becomes truthful once on.
 *
 *   year-end-sale                    Dry run: show current + proposed promotions. No writes.
 *   year-end-sale --apply            Enable the 4 spend/save slabs (what the banner promises).
 *   year-end-sale --apply --member   Also enable the silent 15% discount for signed-in customers.
 *   year-end-sale --off --apply      Disable: clear member rate and all slabs.
 *
 * The member discount STACKS with coupons, slabs and wallet; keep it off unless you want that.
 * Safe to run more than once (idempotent).
 */
import { MEMBER_RATE_DEFAULT, YEAR_END_SLABS_DEFAULT } from '../modules/pricing/rules.js';
import { SettingsModel } from '../modules/settings/settings.js';
import { runCommand } from './run.js';

await runCommand(
  (_env, _uri, args) => ({ apply: args.includes('--apply'), off: args.includes('--off'), member: args.includes('--member') }),
  async (_ctx, { apply, off, member }) => {
    const current = await SettingsModel.findById('store', 'promotions').lean();
    const now = current?.promotions ?? { memberRate: 0, yearEndSlabs: [] };

    const next = off
      ? { memberRate: 0, yearEndSlabs: [] }
      : { memberRate: member ? MEMBER_RATE_DEFAULT : 0, yearEndSlabs: YEAR_END_SLABS_DEFAULT.map((s) => ({ spend: s.spend, save: s.save })) };

    const lines = [
      `Current: member ${now.memberRate / 100}% · ${now.yearEndSlabs?.length ?? 0} slab(s)`,
      `Proposed: member ${next.memberRate / 100}% · ${next.yearEndSlabs.length} slab(s)`,
      ...next.yearEndSlabs.map((s) => `  spend ₹${(s.spend / 100).toLocaleString('en-IN')} → save ₹${(s.save / 100).toLocaleString('en-IN')}`),
    ];

    if (!apply) {
      lines.push('', 'DRY RUN — no changes written. Re-run with --apply (add --off to disable).');
      return lines.join('\n');
    }

    await SettingsModel.updateOne({ _id: 'store' }, { $set: { promotions: next }, $inc: { revision: 1 } }, { upsert: true });
    lines.push('', `APPLIED — promotions ${off ? 'disabled' : 'enabled'}.`);
    return lines.join('\n');
  },
);
