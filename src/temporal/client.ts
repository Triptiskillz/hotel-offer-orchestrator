import { Client, Connection } from '@temporalio/client';
import { config } from '../config';
import { withRetry } from './connection';

let clientPromise: Promise<Client> | undefined;

export function getTemporalClient(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = withRetry('Temporal client connection', () =>
      Connection.connect({ address: config.temporalAddress }),
    )
      .then((connection) => new Client({ connection, namespace: config.temporalNamespace }))
      .catch((err) => {
        clientPromise = undefined; // allow a later request to try again
        throw err;
      });
  }
  return clientPromise;
}
