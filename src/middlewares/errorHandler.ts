import type { NextFunction, Request, Response } from 'express';
import { WorkflowFailedError } from '@temporalio/client';
import { createLogger } from '../utils/logger';
import { HttpError } from '../utils/HttpError';

const log = createLogger('error');

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: 'Not found' });
}

// Express recognises error middleware by its 4 arguments, so `_next` must stay.
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof WorkflowFailedError) {
    const cause = err.cause as { type?: string; message?: string } | undefined;
    const allDown = cause?.type === 'AllSuppliersDown';
    log.error('Workflow failed', { url: req.originalUrl, cause: cause?.message });
    res.status(allDown ? 502 : 500).json({ error: allDown ? 'All suppliers are unavailable' : 'Workflow failed' });
    return;
  }
  log.error('Unhandled error', { url: req.originalUrl, error: (err as Error)?.message, stack: (err as Error)?.stack });
  res.status(500).json({ error: 'Internal server error' });
}
