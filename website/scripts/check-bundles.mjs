// Runs at the end of every build: fails if development-only or cross-app code reached a bundle.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const development = ['DEV_FIXTURE', 'Fixture', 'fixture', 'dev/components', 'dev/signed-out', 'example.com/', 'Khushi'];
const rules = {
  // Present in admin's route map only.
  website: { forbidden: [...development, 'Missed Bookings', 'rapido-orders'], required: ['All Products'] },
  admin: { forbidden: [...development, 'All Products'], required: ['Missed Bookings'] },
};

let failed = false;
for (const [app, { forbidden, required }] of Object.entries(rules)) {
  const dir = path.join(root, app, 'dist');
  const text = readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(js|css|html)$/.test(file))
    .map((file) => readFileSync(path.join(dir, file), 'utf8'))
    .join('\n');
  const found = forbidden.filter((word) => text.includes(word));
  const missing = required.filter((word) => !text.includes(word));
  if (found.length > 0) console.error(`${app} bundle contains: ${found.join(', ')}`);
  if (missing.length > 0) console.error(`${app} bundle is missing: ${missing.join(', ')}`);
  failed ||= found.length > 0 || missing.length > 0;
}
if (failed) process.exit(1);
console.log('Bundles contain no development or cross-app code.');
