import type { Request } from 'express';
import { HttpError } from '../utils/HttpError';
import type { HotelSearchInput } from '../types/hotel.types';

function parsePrice(raw: unknown, field: string): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  const n = Number(raw);
  if (typeof raw !== 'string' || !Number.isFinite(n) || n < 0) {
    throw new HttpError(400, `${field} must be a non-negative number`);
  }
  return n;
}

/** Validate and normalise GET /api/hotels query params. */
export function parseHotelSearch(query: Request['query']): HotelSearchInput {
  const city = typeof query.city === 'string' ? query.city.trim().toLowerCase() : '';
  if (!city) throw new HttpError(400, 'Query parameter "city" is required');
  if (!/^[a-z\s-]{1,50}$/.test(city)) throw new HttpError(400, 'Invalid city');

  const minPrice = parsePrice(query.minPrice, 'minPrice');
  const maxPrice = parsePrice(query.maxPrice, 'maxPrice');
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new HttpError(400, 'minPrice cannot be greater than maxPrice');
  }

  // Optional test hook: ?simulateDown=A, ?simulateDown=B or ?simulateDown=A,B
  const simulateDown =
    typeof query.simulateDown === 'string'
      ? (query.simulateDown
          .toUpperCase()
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s === 'A' || s === 'B') as Array<'A' | 'B'>)
      : [];

  return { city, minPrice, maxPrice, simulateDown };
}
