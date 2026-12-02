import { supplierAHotels, supplierBHotels } from '../data/suppliers.data';
import { SUPPLIER_IDS, type SupplierId } from '../constants/suppliers';
import type { SupplierHotel } from '../types/hotel.types';

export type { SupplierId };

const inventory: Record<SupplierId, SupplierHotel[]> = { A: supplierAHotels, B: supplierBHotels };

/** In-memory up/down switch so supplier outages can be simulated at runtime. */
const status: Record<SupplierId, boolean> = { A: true, B: true };

export function isSupplierId(id: string): id is SupplierId {
  return (SUPPLIER_IDS as readonly string[]).includes(id);
}

export function isSupplierUp(id: SupplierId): boolean {
  return status[id];
}

export function setSupplierUp(id: SupplierId, up: boolean): void {
  status[id] = up;
}

export function getSupplierHotels(id: SupplierId, city?: string): SupplierHotel[] {
  const list = inventory[id];
  return city ? list.filter((h) => h.city === city) : list;
}
