import type { SupplierHotel } from '../types/hotel.types';

/** Static mock inventory. Names overlap between A and B so comparisons are meaningful. */
export const supplierAHotels: SupplierHotel[] = [
  { hotelId: 'a1', name: 'Holtin', price: 6000, city: 'delhi', commissionPct: 10 },
  { hotelId: 'a2', name: 'Radison', price: 5900, city: 'delhi', commissionPct: 13 },
  { hotelId: 'a3', name: 'Taj Palace', price: 9800, city: 'delhi', commissionPct: 15 },
  { hotelId: 'a4', name: 'Lemon Tree', price: 3200, city: 'delhi', commissionPct: 8 },
  { hotelId: 'a5', name: 'Novotel', price: 4500, city: 'delhi', commissionPct: 11 },
  { hotelId: 'a6', name: 'Trident', price: 11000, city: 'mumbai', commissionPct: 14 },
  { hotelId: 'a7', name: 'Holtin', price: 7200, city: 'mumbai', commissionPct: 10 },
];

export const supplierBHotels: SupplierHotel[] = [
  { hotelId: 'b1', name: 'Holtin', price: 5340, city: 'delhi', commissionPct: 20 },
  { hotelId: 'b2', name: 'Radison', price: 6100, city: 'delhi', commissionPct: 12 },
  { hotelId: 'b3', name: 'Taj Palace', price: 9500, city: 'delhi', commissionPct: 16 },
  { hotelId: 'b4', name: 'The Oberoi', price: 12500, city: 'delhi', commissionPct: 18 },
  { hotelId: 'b5', name: 'Ibis', price: 2800, city: 'delhi', commissionPct: 9 },
  { hotelId: 'b6', name: 'Trident', price: 10400, city: 'mumbai', commissionPct: 12 },
  { hotelId: 'b7', name: 'Sea Princess', price: 6800, city: 'mumbai', commissionPct: 10 },
];
