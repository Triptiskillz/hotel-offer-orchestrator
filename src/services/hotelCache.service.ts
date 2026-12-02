import { config } from '../config';
import { getRedis } from '../config/redis';
import type { BestOffer } from '../types/hotel.types';

/*
 * Storage layout per city:
 *   hotels:{city}:by_price  ZSET  member = hotel key, score = price
 *   hotels:{city}:data      HASH  field  = hotel key, value = JSON(BestOffer)
 * The sorted set lets Redis do the price-range filtering (ZRANGEBYSCORE).
 */
const keys = (city: string) => ({
  zset: `hotels:${city}:by_price`,
  hash: `hotels:${city}:data`,
});

/** Replace the cached offers for a city. */
export async function saveOffers(city: string, offers: BestOffer[]): Promise<void> {
  const { zset, hash } = keys(city);
  const tx = getRedis().multi().del(zset, hash);
  for (const o of offers) {
    const member = o.name.toLowerCase();
    tx.zadd(zset, o.price, member);
    tx.hset(hash, member, JSON.stringify(o));
  }
  if (offers.length > 0) {
    tx.expire(zset, config.cacheTtlSeconds).expire(hash, config.cacheTtlSeconds);
  }
  const res = await tx.exec();
  const failed = res?.find(([err]) => err);
  if (failed) throw failed[0];
}

/** Price-range query executed inside Redis, ordered by price. */
export async function findOffersByPrice(city: string, min?: number, max?: number): Promise<BestOffer[]> {
  const { zset, hash } = keys(city);
  const redis = getRedis();
  const members = await redis.zrangebyscore(zset, min ?? '-inf', max ?? '+inf');
  if (members.length === 0) return [];
  const values = await redis.hmget(hash, ...members);
  return values.filter((v): v is string => v !== null).map((v) => JSON.parse(v) as BestOffer);
}
