import { MongoMemoryServer } from 'mongodb-memory-server-core';
import request from 'supertest';
import { afterEach, describe, expect, inject, it, vi } from 'vitest';
import { createDatabase, type Database } from '../src/database/database.js';
import { logger, testApp } from './helpers.js';

let database: Database | undefined;
let server: MongoMemoryServer | undefined;

afterEach(async () => {
  await database?.close();
  await server?.stop();
  database = undefined;
  server = undefined;
});

describe('database', () => {
  it('reports not ready before connecting, and live regardless', async () => {
    database = createDatabase(inject('mongoUri'), logger);
    const app = testApp({}, { database });
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ error: { code: 'NOT_READY' } });
    await request(app).get('/api/v1/health/live').expect(200);
  });

  it('supports transactions', async () => {
    database = createDatabase(inject('mongoUri'), logger);
    await database.connect();
    const items = database.connection.collection('tx_items');
    await items.insertOne({ kept: true });
    await expect(
      database.connection.transaction(async (session) => {
        await items.insertOne({ kept: false }, { session });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await items.countDocuments({ kept: true })).toBe(1);
    expect(await items.countDocuments({ kept: false })).toBe(0);
  });

  it('is 503 after the database drops and 200 after it recovers', async () => {
    server = await MongoMemoryServer.create();
    const port = server.instanceInfo?.port;
    database = createDatabase(server.getUri(), logger);
    await database.connect();
    const app = testApp({}, { database });
    const ready = async () => (await request(app).get('/api/v1/health/ready')).status;
    expect(await ready()).toBe(200);

    await server.stop();
    await vi.waitFor(async () => expect(await ready()).toBe(503), { timeout: 15_000 });

    server = await MongoMemoryServer.create({ instance: { port } });
    await vi.waitFor(async () => expect(await ready()).toBe(200), {
      timeout: 30_000,
      interval: 250,
    });
  });

  it('retries the first connection until the database appears', async () => {
    const probe = await MongoMemoryServer.create();
    const uri = probe.getUri();
    const port = probe.instanceInfo?.port;
    await probe.stop();

    database = createDatabase(uri, logger);
    const connecting = database.connect();
    expect(await database.isReady()).toBe(false);
    server = await MongoMemoryServer.create({ instance: { port } });
    await connecting;
    expect(await database.isReady()).toBe(true);
  });

  it('stops retrying when closed', async () => {
    database = createDatabase('mongodb://127.0.0.1:1/none', logger);
    const connecting = database.connect();
    await database.close();
    await connecting;
  });
});
