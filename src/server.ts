import 'dotenv/config';
import { createApp } from './app';
import { config } from './config';
import { createLogger } from './utils/logger';
import { getTemporalClient } from './temporal/client';

const log = createLogger('server');
const app = createApp();

const server = app.listen(config.port, () => log.info(`API listening on :${config.port}`));

// Warm up the Temporal connection in the background.
getTemporalClient().catch((err) => log.error('Temporal not reachable yet', { error: (err as Error).message }));

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    log.info(`Received ${sig}, shutting down`);
    server.close(() => process.exit(0));
  });
}
