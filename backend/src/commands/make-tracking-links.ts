/**
 * Generates per-person tracked recovery links from a JSON file.
 *
 *   node scripts/command.mjs make-tracking-links <input.json> [--campaign <name>] [--apply]
 *
 * Input JSON format:
 *   [{ "name": "Priya", "phone": "+919876543210", "productSlug": "kanchipuram-silk-saree", "destinationPath": "/product/kanchipuram-silk-saree" }]
 *
 * - Default campaign: wa-recovery-<today> (IST YYYY-MM-DD)
 * - Reuses existing link for same phone + campaign + productSlug
 * - Dry-run by default; pass --apply to write to MongoDB
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { TrackedLinkModel } from '../modules/tracking/tracking.model.js';
import { generateTrackingCode, safeDestinationPath } from '../modules/tracking/tracking.service.js';
import { runCommand, typedPath } from './run.js';

const DEFAULT_BASE_URL = 'https://khushicollections.com';
const IST_OFFSET_MS = 5.5 * 3_600_000;

function todayInIst(): string {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

const entrySchema = z.object({
  name: z.string().trim().default(''),
  phone: z.string().trim().min(1, 'phone is required'),
  productSlug: z.string().trim().optional(),
  destinationPath: z.string().trim().optional(),
});

const inputSchema = z.array(entrySchema).min(1, 'Input JSON must contain at least one recipient');

interface ParsedArgs {
  filePath: string;
  campaign: string;
  baseUrl: string;
  apply: boolean;
}

function parseArgs(args: string[]): ParsedArgs {
  let filePath = '';
  let campaign = `wa-recovery-${todayInIst()}`;
  let baseUrl = DEFAULT_BASE_URL;
  let apply = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--apply') {
      apply = true;
    } else if (arg === '--campaign') {
      const val = (args[++i] ?? '').trim();
      if (!val) throw new Error('--campaign requires a value');
      campaign = val;
    } else if (arg === '--base-url') {
      const val = (args[++i] ?? '').trim().replace(/\/+$/, '');
      if (!val) throw new Error('--base-url requires a value');
      baseUrl = val;
    } else if (arg === '--file') {
      const val = (args[++i] ?? '').trim();
      if (!val) throw new Error('--file requires a value');
      filePath = val;
    } else if (!arg.startsWith('-') && !filePath) {
      filePath = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!filePath) {
    throw new Error('Usage: make-tracking-links <input.json> [--campaign <name>] [--apply]');
  }

  return { filePath: typedPath(filePath), campaign, baseUrl, apply };
}

function resolveTarget(entry: z.infer<typeof entrySchema>): { productSlug: string; destinationPath: string } {
  let productSlug = (entry.productSlug ?? '').trim();
  let destinationPath = (entry.destinationPath ?? '').trim();

  if (!destinationPath) {
    destinationPath = productSlug ? `/product/${encodeURIComponent(productSlug)}` : '/';
  } else {
    destinationPath = safeDestinationPath(destinationPath);
    if (!productSlug) {
      const match = /^\/product\/([^/?#]+)/.exec(destinationPath);
      if (match?.[1]) {
        try {
          productSlug = decodeURIComponent(match[1]);
        } catch {
          productSlug = match[1];
        }
      }
    }
  }
  return { productSlug, destinationPath };
}

async function allocateUniqueCode(reserved: Set<string>): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = generateTrackingCode(8);
    if (reserved.has(candidate)) continue;
    const exists = await TrackedLinkModel.exists({ code: candidate });
    if (!exists) {
      reserved.add(candidate);
      return candidate;
    }
  }
  throw new Error('Failed to generate a unique tracking code after 20 attempts');
}

await runCommand(
  (_env, _uri, args) => {
    const parsed = parseArgs(args);
    const raw = readFileSync(parsed.filePath, 'utf8');
    const json: unknown = JSON.parse(raw);
    const recipients = inputSchema.parse(json);
    return { ...parsed, recipients };
  },
  async (_ctx, { campaign, baseUrl, apply, recipients }) => {
    const reservedCodes = new Set<string>();
    const lines: string[] = [
      `Campaign: ${campaign}`,
      `Recipients: ${recipients.length}`,
      '',
    ];

    let createdCount = 0;
    let reusedCount = 0;

    for (const recipient of recipients) {
      const { productSlug, destinationPath } = resolveTarget(recipient);
      const existing = await TrackedLinkModel.findOne(
        { customerPhone: recipient.phone, campaign, productSlug },
        'code destinationPath',
      ).lean();

      if (existing) {
        reusedCount += 1;
        lines.push(`${recipient.name || recipient.phone} (${recipient.phone}) [reused] -> ${baseUrl}/r/${existing.code}`);
        continue;
      }

      const code = await allocateUniqueCode(reservedCodes);
      createdCount += 1;

      if (apply) {
        await TrackedLinkModel.create({
          code,
          campaign,
          customerName: recipient.name,
          customerPhone: recipient.phone,
          destinationPath,
          productSlug,
        });
      }

      const tag = apply ? 'created' : 'would-create';
      lines.push(`${recipient.name || recipient.phone} (${recipient.phone}) [${tag}] -> ${baseUrl}/r/${code}`);
    }

    lines.push('');
    if (!apply) {
      lines.push(
        `DRY RUN — ${createdCount} new link(s) would be created, ${reusedCount} existing link(s) reused. Re-run with --apply to write.`,
      );
    } else {
      lines.push(`APPLIED — ${createdCount} new link(s) created, ${reusedCount} existing link(s) reused.`);
    }

    return lines.join('\n');
  },
);
