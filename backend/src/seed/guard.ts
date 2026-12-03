import type { Connection } from 'mongoose';
import { z } from 'zod';
import { describeTarget, isLocalHost } from '../database/hosts.js';

export interface SeedTarget {
  allowRemote: boolean;
}

const refuse = (reason: string) => new Error(`Seeding refused: ${reason}`);

/** Decides before any connection is made. Messages never contain the host or credentials. */
export function checkSeedTarget(env: string, uri: string, args: readonly string[]): SeedTarget {
  if (env === 'production') throw refuse('it never runs in production');
  const target = describeTarget(uri);
  if (target.local) return { allowRemote: false };
  if (!args.includes('--allow-remote')) {
    throw refuse('the database is not on this computer (needs --allow-remote and --database=<name>)');
  }
  const named = args.find((arg) => arg.startsWith('--database='))?.slice('--database='.length);
  if (!named || named !== target.name) {
    throw refuse('--database must give the exact database name that MONGODB_URI contains');
  }
  return { allowRemote: true };
}

const helloSchema = z.object({
  hosts: z.array(z.string()).optional(),
  passives: z.array(z.string()).optional(),
});

/** A local address can still lead to a replica set elsewhere, so ask the server for its members. */
export async function checkConnectedHosts(connection: Connection, target: SeedTarget): Promise<void> {
  if (target.allowRemote) return;
  const hello = helloSchema.parse(await connection.db?.admin().command({ hello: 1 }));
  if (![...(hello.hosts ?? []), ...(hello.passives ?? [])].every(isLocalHost)) {
    throw refuse('the database is part of a replica set on other computers');
  }
}
