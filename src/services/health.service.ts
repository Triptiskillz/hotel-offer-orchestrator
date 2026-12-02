import { config } from '../config';
import { getRedis } from '../config/redis';
import { getTemporalClient } from '../temporal/client';

interface ProbeResult {
  name: string;
  status: 'up' | 'down';
  latencyMs: number;
  error?: string;
}

async function probe(name: string, fn: () => Promise<unknown>): Promise<ProbeResult> {
  const start = Date.now();
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), config.supplierTimeoutMs)),
    ]);
    return { name, status: 'up', latencyMs: Date.now() - start };
  } catch (err) {
    return { name, status: 'down', latencyMs: Date.now() - start, error: (err as Error).message };
  }
}

async function checkSupplier(path: string) {
  const res = await fetch(new URL(path, config.supplierBaseUrl), {
    signal: AbortSignal.timeout(config.supplierTimeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/** Checks both suppliers (plus Redis and Temporal) in parallel. */
export async function getHealth() {
  const [supplierA, supplierB, redis, temporal] = await Promise.all([
    probe('Supplier A', () => checkSupplier('/supplierA/hotels')),
    probe('Supplier B', () => checkSupplier('/supplierB/hotels')),
    probe('Redis', () => getRedis().ping()),
    probe('Temporal', async () => (await getTemporalClient()).connection.ensureConnected()),
  ]);
  const allUp = [supplierA, supplierB, redis, temporal].every((p) => p.status === 'up');

  return {
    status: allUp ? ('ok' as const) : ('degraded' as const),
    timestamp: new Date().toISOString(),
    suppliers: { supplierA, supplierB },
    dependencies: { redis, temporal },
  };
}
