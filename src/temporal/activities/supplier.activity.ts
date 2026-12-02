import { ApplicationFailure, log } from '@temporalio/activity';
import { config } from '../../config';
import { SUPPLIERS, type SupplierId } from '../../constants/suppliers';
import type { SupplierHotel, SupplierResult } from '../../types/hotel.types';

function isSupplierHotel(x: unknown): x is SupplierHotel {
  const h = x as SupplierHotel;
  return (
    !!h &&
    typeof h.name === 'string' &&
    typeof h.price === 'number' &&
    Number.isFinite(h.price) &&
    typeof h.commissionPct === 'number'
  );
}

/** Fetch the hotel list for a city from one supplier. 5xx/network errors are retried by Temporal. */
export async function fetchSupplierHotels(id: SupplierId, city: string, forceFail = false): Promise<SupplierResult> {
  const supplier = SUPPLIERS[id];
  const url = new URL(supplier.path, config.supplierBaseUrl);
  url.searchParams.set('city', city);
  if (forceFail) url.searchParams.set('fail', 'true');

  log.info('Calling supplier', { supplier: supplier.name, city });
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(config.supplierTimeoutMs) });
  } catch (err) {
    log.warn('Supplier request failed', { supplier: supplier.name, error: (err as Error).message });
    throw err; // retryable
  }

  if (res.status >= 500) {
    log.warn('Supplier returned server error', { supplier: supplier.name, status: res.status });
    throw ApplicationFailure.retryable(`${supplier.name} responded ${res.status}`, 'SupplierUnavailable');
  }
  if (!res.ok) {
    throw ApplicationFailure.nonRetryable(`${supplier.name} responded ${res.status}`, 'SupplierBadResponse');
  }

  const body: unknown = await res.json();
  if (!Array.isArray(body)) {
    throw ApplicationFailure.nonRetryable(`${supplier.name} returned a non-array payload`, 'SupplierBadResponse');
  }
  const hotels = body.filter(isSupplierHotel);
  if (hotels.length !== body.length) {
    log.warn('Dropped malformed hotel records', { supplier: supplier.name, dropped: body.length - hotels.length });
  }

  log.info('Supplier responded', { supplier: supplier.name, city, count: hotels.length });
  return { supplier: supplier.name, hotels };
}
