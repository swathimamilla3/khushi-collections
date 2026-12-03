import { AppError } from './errors.js';

/**
 * For work that takes much memory: so many at a time, so many that wait, and the rest is asked to come back.
 * Without it a few requests at once could take all the memory of a small server.
 */
export function createGate(running: number, waiting: number): <T>(work: () => Promise<T>) => Promise<T> {
  let busy = 0;
  const queue: (() => void)[] = [];
  return async (work) => {
    if (busy >= running) {
      if (queue.length >= waiting) throw new AppError(503, 'BUSY', 'The store is busy. Please try again in a moment');
      // Its place is handed over, so nobody can come in between.
      await new Promise<void>((resolve) => queue.push(resolve));
    } else {
      busy += 1;
    }
    try {
      return await work();
    } finally {
      const next = queue.shift();
      if (next) next();
      else busy -= 1;
    }
  };
}
