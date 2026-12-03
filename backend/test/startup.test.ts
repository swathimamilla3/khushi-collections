import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, onTestFinished } from 'vitest';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Every variable is set, so a developer's own .env never reaches these processes.
const baseEnv = {
  ...process.env,
  HOST: '127.0.0.1',
  PORT: '0',
  PUBLIC_URL: 'https://store.example',
  STORE_NAME: 'Test Store',
  STORE_CURRENCY: 'INR',
  LOG_LEVEL: 'info',
  ...Object.fromEntries(
    ['OTP_PROVIDER', 'FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_APP_ID',
      'EMAIL_PROVIDER', 'SMTP_URL', 'EMAIL_FROM'].map((name) => [name, '']),
  ),
};

function start(script: string, args: string[], env: Record<string, string>) {
  const child = spawn(process.execPath, ['--import', 'tsx', script, ...args], {
    env: { ...baseEnv, ...env },
  });
  const output = { text: '' };
  child.stdout.on('data', (chunk: Buffer) => (output.text += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output.text += chunk.toString()));
  return { child, output };
}

async function runToExit(...args: Parameters<typeof start>) {
  const { child, output } = start(...args);
  const [code] = (await once(child, 'close')) as [number | null];
  return { code, text: output.text };
}

it('a production start without MONGODB_URI exits non-zero and names it', async () => {
  const result = await runToExit(file('../src/main.ts'), [], {
    NODE_ENV: 'production',
    MONGODB_URI: '',
  });
  expect(result.code).toBe(1);
  expect(result.text).toContain('MONGODB_URI');
});

it('dev:local is refused in production', async () => {
  const env = { NODE_ENV: 'production', MONGODB_URI: 'mongodb://db.example/x' };
  for (const script of ['../src/main.ts', '../scripts/check-dev-local.mjs']) {
    const result = await runToExit(file(script), ['--memory-db'], env);
    expect(result.code).toBe(1);
    expect(result.text).toContain('dev:local');
  }
});

it('dev:local passes the flag to the backend', () => {
  const scripts = (path: string) =>
    (JSON.parse(readFileSync(file(path), 'utf8')) as { scripts: Record<string, string> }).scripts;
  expect(scripts('../../package.json')['dev:local']).toContain('npm run dev:local -w backend');
  expect(scripts('../package.json')['dev:local']).toContain('--memory-db');
});

it.each([
  ['in-memory', ['--memory-db']],
  ['external', []],
])('logs an %s database without host or credentials', async (kind, args) => {
  // Killing the process on Windows leaves its database files (about 200 MB) behind.
  const temp = mkdtempSync(path.join(tmpdir(), 'startup-test-'));
  onTestFinished(() => rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }));
  const { child, output } = start(file('../src/main.ts'), args, {
    TEMP: temp,
    TMP: temp,
    TMPDIR: temp,
    NODE_ENV: 'development',
    MONGODB_URI: 'mongodb://someuser:hunter2@127.0.0.2:1/x',
  });
  const closed = once(child, 'close');
  const done = kind === 'in-memory' ? 'database connected' : 'will retry';
  await new Promise<void>((resolve) => {
    child.stdout.on('data', () => {
      if (output.text.includes(done)) resolve();
    });
    child.on('close', () => resolve());
  });
  child.kill();
  await closed;
  expect(output.text).toContain(done);
  expect(output.text).toContain(`"database":"${kind}"`);
  expect(output.text).not.toMatch(/hunter2|someuser|127.0.0.2/);
});
