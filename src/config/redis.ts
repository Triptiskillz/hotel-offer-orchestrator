import Redis from 'ioredis';
import { config } from '.';
import { createLogger } from '../utils/logger';

const log = createLogger('redis');
let client: Redis | undefined;

/** Shared Redis client (created on first use). */
export function getRedis(): Redis {
  if (!client) {
    client = new Redis(config.redisUrl, { maxRetriesPerRequest: 2 });
    client.on('error', (err) => log.error('Redis connection error', { error: err.message }));
  }
  return client;
}
