import type { BestOffer, SupplierResult } from '../types/hotel.types';

/**
 * Deduplicate hotels across suppliers by name (case/whitespace-insensitive)
 * and keep the cheapest offer for each. On a price tie the first supplier
 * in the input order wins. Result is sorted by price ascending.
 *
 * Pure and deterministic, so it is safe to run inside a Temporal workflow.
 */
export function selectBestOffers(results: SupplierResult[]): BestOffer[] {
  const best = new Map<string, BestOffer>();

  for (const { supplier, hotels } of results) {
    for (const h of hotels) {
      const key = h.name.trim().toLowerCase();
      const current = best.get(key);
      if (!current || h.price < current.price) {
        best.set(key, {
          name: h.name.trim(),
          price: h.price,
          supplier,
          commissionPct: h.commissionPct,
        });
      }
    }
  }

  return [...best.values()].sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
}
