import type { NextFunction, Request, Response } from 'express';
import { searchHotels } from '../services/hotel.service';
import { parseHotelSearch } from '../validators/hotel.validator';

/** GET /api/hotels?city=delhi[&minPrice=&maxPrice=] */
export async function getHotels(req: Request, res: Response, next: NextFunction) {
  try {
    const input = parseHotelSearch(req.query);
    const hotels = await searchHotels(input);
    res.json(hotels);
  } catch (err) {
    next(err);
  }
}
