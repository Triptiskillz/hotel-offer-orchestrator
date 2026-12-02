import { randomUUID } from 'node:crypto';
import { config } from '../config';
import { createLogger } from '../utils/logger';
import type { BestOffer, HotelSearchInput } from '../types/hotel.types';
import { getTemporalClient } from '../temporal/client';
import type { hotelOffersWorkflow } from '../temporal/workflows';

const log = createLogger('hotel.service');

/** Runs the Temporal workflow that fetches, dedupes, stores and (optionally) filters offers. */
export async function searchHotels(input: HotelSearchInput): Promise<BestOffer[]> {
  const client = await getTemporalClient();
  const workflowId = `hotel-offers-${input.city}-${randomUUID()}`;
  log.info('Starting workflow', { workflowId, ...input });

  return client.workflow.execute<typeof hotelOffersWorkflow>('hotelOffersWorkflow', {
    taskQueue: config.taskQueue,
    workflowId,
    args: [input],
    workflowExecutionTimeout: '30 seconds',
  });
}
