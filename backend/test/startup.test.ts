import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

it('a production start without MONGODB_URI exits non-zero and names it', async () => {
  const main = fileURLToPath(new URL('../src/main.ts', import.meta.url));
  const child = spawn(process.execPath, ['--import', 'tsx', main], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      // Blank, not absent, so a developer's own .env cannot supply it.
      MONGODB_URI: '',
      PUBLIC_URL: 'https://store.example',
      STORE_NAME: 'Test Store',
      STORE_CURRENCY: 'USD',
    },
  });
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const [code] = (await once(child, 'close')) as [number];
  expect(code).not.toBe(0);
  expect(stderr).toContain('MONGODB_URI');
});
