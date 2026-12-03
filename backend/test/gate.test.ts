import { expect, it } from 'vitest';
import { createGate } from '../src/http/gate.js';

it('runs so many at a time, lets so many wait, and refuses the rest', async () => {
  const gate = createGate(2, 3);
  let now = 0;
  let most = 0;
  const work = async () => {
    most = Math.max(most, (now += 1));
    await new Promise((resolve) => setTimeout(resolve, 10));
    now -= 1;
    return 'done';
  };
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => gate(work)));
  expect(most).toBe(2);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
  for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject({ status: 503, code: 'BUSY' });
  // Its places are free again, also after work that failed.
  await expect(gate(() => Promise.reject(new Error('broken')))).rejects.toThrow('broken');
  expect(await Promise.all([gate(work), gate(work), gate(work)])).toEqual(['done', 'done', 'done']);
  expect(most).toBe(2);
});
