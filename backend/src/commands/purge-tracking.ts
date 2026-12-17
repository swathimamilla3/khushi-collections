/**
 * Deletes tracked link records by campaign and/or creation date (privacy purge).
 *
 *   node scripts/command.mjs purge-tracking --campaign <name> [--before <YYYY-MM-DD>] [--apply]
 *   node scripts/command.mjs purge-tracking --before <YYYY-MM-DD> [--apply]
 *
 * Dry-run by default; pass --apply to delete matching records.
 */
import { TrackedLinkModel } from '../modules/tracking/tracking.model.js';
import { runCommand } from './run.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface PurgeArgs {
  campaign?: string;
  before?: string;
  apply: boolean;
}

function parseArgs(args: string[]): PurgeArgs {
  let campaign: string | undefined;
  let before: string | undefined;
  let apply = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--apply') {
      apply = true;
    } else if (arg === '--campaign') {
      const val = (args[++i] ?? '').trim();
      if (!val) throw new Error('--campaign requires a value');
      campaign = val;
    } else if (arg === '--before') {
      const val = (args[++i] ?? '').trim();
      if (!DATE_RE.test(val)) throw new Error('--before must be in YYYY-MM-DD format');
      before = val;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!campaign && !before) {
    throw new Error('Usage: purge-tracking [--campaign <name>] [--before <YYYY-MM-DD>] [--apply] (provide at least one filter)');
  }

  return {
    ...(campaign ? { campaign } : {}),
    ...(before ? { before } : {}),
    apply,
  };
}

await runCommand(
  (_env, _uri, args) => parseArgs(args),
  async (_ctx, { campaign, before, apply }) => {
    const filter: Record<string, unknown> = {};
    if (campaign) filter.campaign = campaign;
    if (before) {
      filter.createdAt = { $lt: new Date(`${before}T00:00:00.000Z`) };
    }

    const matched = await TrackedLinkModel.countDocuments(filter);
    const scope = [campaign ? `campaign="${campaign}"` : null, before ? `before=${before}` : null].filter(Boolean).join(', ');

    if (!apply) {
      return `DRY RUN (${scope}) — ${matched} tracked link record(s) match. Re-run with --apply to delete.`;
    }

    const result = await TrackedLinkModel.deleteMany(filter);
    return `APPLIED (${scope}) — deleted ${result.deletedCount} tracked link record(s).`;
  },
);
