import type { Request, Response } from 'express';
import { createLogger } from '../utils/logger';
import {
  getSupplierHotels,
  isSupplierId,
  isSupplierUp,
  setSupplierUp,
  type SupplierId,
} from '../services/supplier.service';

const log = createLogger('supplier.controller');

/** Factory for GET /supplierA/hotels and GET /supplierB/hotels (mock supplier APIs). */
export function getSupplierHotelsHandler(id: SupplierId) {
  return (req: Request, res: Response) => {
    // `?fail=true` forces a failure for a single call; the status switch fails all calls.
    if (!isSupplierUp(id) || req.query.fail === 'true') {
      log.warn(`Supplier ${id} returning 503 (simulated outage)`);
      res.status(503).json({ error: `Supplier ${id} unavailable` });
      return;
    }
    const city = typeof req.query.city === 'string' ? req.query.city.trim().toLowerCase() : undefined;
    res.json(getSupplierHotels(id, city));
  };
}

/** POST /admin/suppliers/:id  { "up": false } */
export function setSupplierStatus(req: Request, res: Response) {
  const id = req.params.id.toUpperCase();
  if (!isSupplierId(id)) {
    res.status(404).json({ error: 'Unknown supplier, use A or B' });
    return;
  }
  if (typeof req.body?.up !== 'boolean') {
    res.status(400).json({ error: 'Body must be { "up": true | false }' });
    return;
  }
  setSupplierUp(id, req.body.up);
  log.info(`Supplier ${id} set ${req.body.up ? 'UP' : 'DOWN'}`);
  res.json({ supplier: id, up: isSupplierUp(id) });
}
