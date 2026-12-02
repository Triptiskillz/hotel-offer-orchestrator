import type { Request, Response } from 'express';
import { getHealth } from '../services/health.service';

/** GET /health — 200 when everything is up, 503 when degraded. */
export async function healthCheck(_req: Request, res: Response) {
  const health = await getHealth();
  res.status(health.status === 'ok' ? 200 : 503).json(health);
}
