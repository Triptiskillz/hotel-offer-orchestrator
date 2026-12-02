import { log } from '@temporalio/activity';
import { findOffersByPrice, saveOffers } from '../../services/hotelCache.service';
import type { BestOffer } from '../../types/hotel.types';

/** Persist the de-duplicated list in Redis. */
export async function saveOffersToRedis(city: string, offers: BestOffer[]): Promise<void> {
  await saveOffers(city, offers);
  log.info('Saved offers to Redis', { city, count: offers.length });
}

/** Price-range filter executed inside Redis via ZRANGEBYSCORE. */
export async function filterOffersInRedis(city: string, minPrice?: number, maxPrice?: number): Promise<BestOffer[]> {
  const offers = await findOffersByPrice(city, minPrice, maxPrice);
  log.info('Filtered offers in Redis', { city, minPrice, maxPrice, count: offers.length });
  return offers;
}
