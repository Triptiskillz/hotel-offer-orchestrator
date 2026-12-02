import express from 'express';
import routes from './routes';
import { requestLogger } from './middlewares/requestLogger';
import { errorHandler, notFound } from './middlewares/errorHandler';

/** Builds the Express app (no `listen` here, so it can be imported by tests). */
export function createApp() {
  const app = express();

  app.use(express.json());
  app.use(requestLogger);

  app.use(routes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
