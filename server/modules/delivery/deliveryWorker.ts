import { describeError, fail } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';
import type { BridgeMessage } from '@shared/validation/bridgeMessage.ts';

import type { BridgeDatabase } from '../../database/database.ts';
import { findDueDeliveries, markDelivered, markFailed } from '../events/index.ts';
import type { DueDelivery } from '../events/index.ts';
import type { Sink } from '../sinks/index.ts';
import { backoffDelayMs } from './deliveryPolicy.ts';
import type { DeliveryPolicy } from './deliveryPolicy.ts';

const DUE_BATCH_SIZE = 50;

const sendSafely = async (sink: Sink, message: BridgeMessage): Promise<Result<void, string>> => {
  try {
    return await sink.send(message);
  } catch (thrown) {
    return fail(describeError(thrown));
  }
};

export interface DeliveryWorkerSettings {
  readonly database: BridgeDatabase;
  readonly sinks: ReadonlyArray<Sink>;
  readonly policy: DeliveryPolicy;
  readonly now: () => number;
}

export interface DeliveryWorker {
  readonly kick: () => void;
  readonly idle: () => Promise<void>;
  readonly start: () => () => void;
}

export const createDeliveryWorker = (settings: DeliveryWorkerSettings): DeliveryWorker => {
  const { database, sinks, policy, now } = settings;
  const sinksByName = new Map(sinks.map((sink) => [sink.name, sink]));

  const deliverOne = async (due: DueDelivery): Promise<void> => {
    const sink = sinksByName.get(due.sink);
    const attempts = due.attempts + 1;
    const outcome = sink === undefined ? null : await sendSafely(sink, due.message);
    if (outcome?.ok === true) {
      await markDelivered(database, due.deliveryId, attempts, now());
      return;
    }
    const nowMs = now();
    await markFailed(database, {
      deliveryId: due.deliveryId,
      attempts,
      errorMessage: outcome === null ? `sink "${due.sink}" is not configured` : outcome.error,
      nextAttemptAt:
        attempts >= policy.maxAttempts ? null : nowMs + backoffDelayMs(policy, attempts),
      nowMs,
    });
  };

  const runDue = async (): Promise<void> => {
    const due = await findDueDeliveries(database, now(), DUE_BATCH_SIZE);
    await Promise.all(due.map(deliverOne));
  };

  let queue: Promise<void> = Promise.resolve();
  const kick = (): void => {
    queue = queue.then(runDue).catch((thrown: unknown) => {
      console.error(`delivery run failed: ${describeError(thrown)}`);
    });
  };

  return {
    kick,
    idle: async () => queue,
    start: () => {
      const timer = setInterval(kick, policy.pollIntervalMs);
      return () => clearInterval(timer);
    },
  };
};
