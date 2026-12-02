import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectBestOffers } from '../src/utils/dedupe';

test('keeps the cheaper offer for overlapping hotels and keeps unique ones', () => {
  const offers = selectBestOffers([
    {
      supplier: 'Supplier A',
      hotels: [
        { hotelId: 'a1', name: 'Holtin', price: 6000, city: 'delhi', commissionPct: 10 },
        { hotelId: 'a2', name: 'Radison', price: 5900, city: 'delhi', commissionPct: 13 },
        { hotelId: 'a3', name: 'Only A', price: 1000, city: 'delhi', commissionPct: 5 },
      ],
    },
    {
      supplier: 'Supplier B',
      hotels: [
        { hotelId: 'b1', name: 'holtin ', price: 5340, city: 'delhi', commissionPct: 20 },
        { hotelId: 'b2', name: 'Radison', price: 6100, city: 'delhi', commissionPct: 12 },
      ],
    },
  ]);

  assert.deepEqual(offers, [
    { name: 'Only A', price: 1000, supplier: 'Supplier A', commissionPct: 5 },
    { name: 'holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
    { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
  ]);
});

test('returns an empty list when no supplier has hotels', () => {
  assert.deepEqual(selectBestOffers([{ supplier: 'Supplier A', hotels: [] }]), []);
});
