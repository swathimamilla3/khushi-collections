import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/** Reads the root .env file if present. Real environment variables take precedence. */
export function readEnvironment(): Record<string, string | undefined> {
  // Same depth from src/config and dist/config: the repository root.
  const file = new URL('../../../.env', import.meta.url);
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  return { ...fromFile, ...process.env };
}
