import type { NextFunction, Request, Response } from 'express';
import { createLogger } from '../utils/logger';

const log = createLogger('http');

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.on('finish', () =>
    log.info('request', { method: req.method, url: req.originalUrl, status: res.statusCode, ms: Date.now() - start }),
  );
  next();
}
