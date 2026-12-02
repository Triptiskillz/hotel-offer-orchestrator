import type { SupplierName } from '../types/hotel.types';

export type SupplierId = 'A' | 'B';

export const SUPPLIER_IDS: readonly SupplierId[] = ['A', 'B'];

export const SUPPLIERS: Record<SupplierId, { name: SupplierName; path: string }> = {
  A: { name: 'Supplier A', path: '/supplierA/hotels' },
  B: { name: 'Supplier B', path: '/supplierB/hotels' },
};
