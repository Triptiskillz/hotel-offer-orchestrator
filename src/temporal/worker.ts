import 'dotenv/config';
import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities';
import { config } from '../config';
import { createLogger } from '../utils/logger';
import { getRedis } from '../config/redis';
import { withRetry } from './connection';

const log = createLogger('worker');

async function main() {
  const connection = await withRetry('Temporal connection', () =>
    NativeConnection.connect({ address: config.temporalAddress }),
  );

  const worker = await Worker.create({
    connection,
    namespace: config.temporalNamespace,
    taskQueue: config.taskQueue,
    workflowsPath: require.resolve('./workflows'),
    activities,
  });

  log.info('Worker started', { taskQueue: config.taskQueue, address: config.temporalAddress });
  await worker.run();
  await connection.close();
  await getRedis().quit();
}

main().catch((err) => {
  log.error('Worker crashed', { error: (err as Error).message, stack: (err as Error).stack });
  process.exit(1);
});
