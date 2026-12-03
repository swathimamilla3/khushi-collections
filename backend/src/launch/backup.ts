import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Transform, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import mongoose, { type mongo } from 'mongoose';
import { z } from 'zod';
import { describeTarget } from '../database/hosts.js';

const { BSON } = mongoose.mongo;
const MANIFEST = 'manifest.json';
const manifestSchema = z.object({
  format: z.literal(1),
  startedAt: z.string(),
  database: z.string(),
  collections: z.array(
    z.object({
      name: z.string().regex(/^[A-Za-z0-9_.-]{1,120}$/),
      documents: z.number().int().min(0),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      indexes: z.array(z.record(z.string(), z.unknown())),
    }),
  ),
});
export type Manifest = z.infer<typeof manifestSchema>;

/** Remembered only while they are useful: sessions and codes of the past are not brought back to life. */
export const NOT_IN_BACKUP: readonly string[] = ['sessions', 'otps', 'passwordresets', 'ratelimits'];

const fileOf = (folder: string, name: string) => path.join(folder, `${name}.bson.gz`);

function hashing() {
  const hash = createHash('sha256');
  const stream = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      done(null, chunk);
    },
  });
  return { stream, digest: () => hash.digest('hex') };
}

/** Writes every collection, as it was at one moment, into a new folder. */
export async function backup(connection: mongoose.Connection, into: string, now = new Date()): Promise<Manifest> {
  const { db } = connection;
  if (!db) throw new Error('The database is not connected');
  await mkdir(path.dirname(path.resolve(into)), { recursive: true });
  // Finished backups have the name that was asked for; a broken one never does.
  const partial = `${path.resolve(into)}.partial`;
  await mkdir(partial, { mode: 0o700 });
  const manifest: Manifest = { format: 1, startedAt: now.toISOString(), database: db.databaseName, collections: [] };
  const session = connection.getClient().startSession({ snapshot: true });
  try {
    const infos = await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray();
    const names = infos.map((c) => c.name).filter((name) => !name.startsWith('system.') && !NOT_IN_BACKUP.includes(name));
    for (const name of names.sort()) {
      let documents = 0;
      const cursor = db.collection(name).find({}, { session, raw: true, sort: { _id: 1 } });
      const count = new Transform({
        writableObjectMode: true,
        transform(chunk: Buffer, _encoding, done) {
          documents += 1;
          done(null, chunk);
        },
      });
      const hash = hashing();
      await pipeline(cursor.stream(), count, hash.stream, createGzip(), createWriteStream(fileOf(partial, name), { flags: 'wx', mode: 0o600 }));
      const indexes = (await db.collection(name).indexes()).filter((index) => index.name !== '_id_');
      manifest.collections.push({ name, documents, sha256: hash.digest(), indexes: indexes.map((index) => Object.fromEntries(Object.entries(index).filter(([key]) => key !== 'v'))) });
    }
    await writeFile(path.join(partial, MANIFEST), BSON.EJSON.stringify(manifest, undefined, 2), { flag: 'wx', mode: 0o600 });
    await rename(partial, into);
  } catch (err) {
    await rm(partial, { recursive: true, force: true });
    throw err;
  } finally {
    await session.endSession();
  }
  return manifest;
}

/** Cuts a stream of BSON into its documents. */
class Documents extends Transform {
  #rest = Buffer.alloc(0);
  constructor() {
    super({ readableObjectMode: true });
  }
  override _transform(chunk: Buffer, _encoding: BufferEncoding, done: TransformCallback) {
    this.#rest = Buffer.concat([this.#rest, chunk]);
    while (this.#rest.length >= 4) {
      const size = this.#rest.readInt32LE(0);
      if (size < 5 || size > 32 * 1024 * 1024) return done(new Error('The backup is damaged'));
      if (this.#rest.length < size) break;
      this.push(Buffer.from(this.#rest.subarray(0, size)));
      this.#rest = this.#rest.subarray(size);
    }
    done();
  }
  override _flush(done: TransformCallback) {
    done(this.#rest.length > 0 ? new Error('The backup is damaged') : null);
  }
}

async function readManifest(folder: string): Promise<Manifest> {
  const parsed = manifestSchema.safeParse(BSON.EJSON.parse(await readFile(path.join(folder, MANIFEST), 'utf8')));
  if (!parsed.success) throw new Error('The folder holds no readable backup');
  return parsed.data;
}

/** Reads all of a backup and compares it with its checksums. Changes nothing. */
export async function verifyBackup(folder: string): Promise<Manifest> {
  const manifest = await readManifest(folder);
  const files = new Set(await readdir(folder));
  for (const { name, documents, sha256 } of manifest.collections) {
    if (!files.has(path.basename(fileOf(folder, name)))) throw new Error(`The backup is damaged: ${name} is missing`);
    let found = 0;
    const hash = hashing();
    const sink = new Transform({
      writableObjectMode: true,
      transform(_document, _encoding, done) {
        found += 1;
        done();
      },
    });
    sink.resume();
    try {
      await pipeline(createReadStream(fileOf(folder, name)), createGunzip(), hash.stream, new Documents(), sink);
    } catch {
      throw new Error(`The backup is damaged: ${name} cannot be read`);
    }
    if (found !== documents || hash.digest() !== sha256) throw new Error(`The backup is damaged: ${name} differs from its checksum`);
  }
  return manifest;
}

/** Fills an empty database. Never writes into one that holds anything. */
export async function restore(connection: mongoose.Connection, folder: string): Promise<Manifest> {
  const { db } = connection;
  if (!db) throw new Error('The database is not connected');
  const manifest = await verifyBackup(folder);
  const existing = await db.listCollections({}, { nameOnly: true }).toArray();
  for (const { name } of existing) {
    if (!name.startsWith('system.') && (await db.collection(name).findOne({}, { projection: { _id: 1 } }))) {
      throw new Error('The database is not empty. Restore into a new database, then change MONGODB_URI to it');
    }
  }
  for (const { name, documents, indexes } of manifest.collections) {
    const collection = db.collection(name);
    let batch: Buffer[] = [];
    let size = 0;
    const flush = async () => {
      if (batch.length > 0) await collection.insertMany(batch.map((raw) => BSON.deserialize(raw, { promoteValues: false, promoteLongs: false })), { writeConcern: { w: 'majority' } });
      batch = [];
      size = 0;
    };
    const source = createReadStream(fileOf(folder, name)).pipe(createGunzip()).pipe(new Documents());
    for await (const raw of source as AsyncIterable<Buffer>) {
      batch.push(raw);
      size += raw.length;
      if (batch.length >= 500 || size > 8 * 1024 * 1024) await flush();
    }
    await flush();
    if (indexes.length > 0) await collection.createIndexes(indexes as unknown as mongo.IndexDescription[]);
    if ((await collection.countDocuments()) !== documents) throw new Error(`${name} does not hold what the backup holds`);
  }
  return manifest;
}

/** The name of the database is typed again, so that a wrong MONGODB_URI is noticed before anything is written. */
export function checkRestoreTarget(uri: string, args: readonly string[]): { folder: string } {
  const folder = args.find((arg) => !arg.startsWith('--'));
  if (!folder) throw new Error('Usage: npm run restore -- <folder of the backup> --database=<exact name>');
  const { name } = describeTarget(uri);
  const typed = args.find((arg) => arg.startsWith('--database='))?.slice('--database='.length);
  if (!name) throw new Error('Restoring refused: MONGODB_URI does not name a database');
  if (typed !== name) throw new Error('Restoring refused: --database must be the exact name of the database in MONGODB_URI');
  return { folder };
}
