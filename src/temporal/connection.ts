import { createLogger } from '../utils/logger';

const log = createLogger('temporal');

/** Retry an async connect step (Temporal may still be booting when containers start). */
export async function withRetry<T>(label: string, fn: () => Promise<T>, attempts = 30, delayMs = 2000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts) throw err;
      log.warn(`${label} failed, retrying`, { attempt: i, error: (err as Error).message });
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
