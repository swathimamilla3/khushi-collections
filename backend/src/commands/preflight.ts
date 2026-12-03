import { readEnvironment } from '../config/env-file.js';
import { preflight } from '../launch/preflight.js';

const LABELS = { ok: 'OK  ', warn: 'WARN', fail: 'FAIL' } as const;
try {
  const checks = await preflight(readEnvironment(), { testPayments: process.argv.includes('--test-payments') });
  for (const { state, name, note } of checks) console.log(`${LABELS[state]}  ${name}: ${note}`);
  const failed = checks.filter((c) => c.state === 'fail').length;
  console.log(failed > 0 ? `\nNot ready: ${failed} to fix.` : '\nReady to start.');
  process.exitCode = failed > 0 ? 1 : 0;
} catch {
  // An unexpected error can hold an address or a key.
  console.error('The preflight could not finish');
  process.exitCode = 1;
}
