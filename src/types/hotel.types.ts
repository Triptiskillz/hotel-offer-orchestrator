/** Raw hotel record returned by a supplier API. */
export interface SupplierHotel {
  hotelId: string;
  name: string;
  price: number;
  city: string;
  commissionPct: number;
}

export type SupplierName = 'Supplier A' | 'Supplier B';

export interface SupplierResult {
  supplier: SupplierName;
  hotels: SupplierHotel[];
}

/** Hotel as returned to the client: best offer per hotel name. */
export interface BestOffer {
  name: string;
  price: number;
  supplier: SupplierName;
  commissionPct: number;
}

export interface HotelSearchInput {
  city: string;
  minPrice?: number;
  maxPrice?: number;
  /** Test hook: force the named supplier(s) to fail, e.g. ['A']. */
  simulateDown?: Array<'A' | 'B'>;
}
