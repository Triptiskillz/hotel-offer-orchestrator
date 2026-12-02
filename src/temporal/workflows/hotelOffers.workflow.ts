import { ApplicationFailure, log, proxyActivities } from '@temporalio/workflow';
import type * as activities from '../activities';
import { selectBestOffers } from '../../utils/dedupe';
import type { BestOffer, HotelSearchInput, SupplierResult } from '../../types/hotel.types';

const supplierActs = proxyActivities<typeof activities>({
  startToCloseTimeout: '5 seconds',
  retry: { initialInterval: '300 milliseconds', backoffCoefficient: 2, maximumAttempts: 3 },
});

const storeActs = proxyActivities<typeof activities>({
  startToCloseTimeout: '5 seconds',
  retry: { initialInterval: '200 milliseconds', maximumAttempts: 5 },
});

/**
 * 1. Call Supplier A and Supplier B in parallel.
 * 2. Tolerate one supplier being down; fail only if both are down.
 * 3. Deduplicate by hotel name, keeping the cheaper offer.
 * 4. Save the list to Redis.
 * 5. If a price range was requested, filter inside Redis.
 */
export async function hotelOffersWorkflow(input: HotelSearchInput): Promise<BestOffer[]> {
  const { city, minPrice, maxPrice, simulateDown = [] } = input;
  log.info('Hotel offers workflow started', { city, minPrice, maxPrice });

  const settled = await Promise.allSettled([
    supplierActs.fetchSupplierHotels('A', city, simulateDown.includes('A')),
    supplierActs.fetchSupplierHotels('B', city, simulateDown.includes('B')),
  ]);

  const results: SupplierResult[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') results.push(r.value);
    else log.warn('Supplier failed after retries, continuing without it', {
      supplier: i === 0 ? 'Supplier A' : 'Supplier B',
      error: r.reason instanceof Error ? r.reason.message : String(r.reason),
    });
  });

  if (results.length === 0) {
    throw ApplicationFailure.nonRetryable('All suppliers are unavailable', 'AllSuppliersDown');
  }

  const offers = selectBestOffers(results);
  log.info('Deduplicated offers', { city, count: offers.length });

  await storeActs.saveOffersToRedis(city, offers);

  if (minPrice !== undefined || maxPrice !== undefined) {
    return storeActs.filterOffersInRedis(city, minPrice, maxPrice);
  }
  return offers;
}
