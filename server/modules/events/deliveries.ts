import { bridgeMessageSchema } from '@shared/validation/bridgeMessage.ts';
import type { BridgeMessage } from '@shared/validation/bridgeMessage.ts';

import type { BridgeDatabase } from '../../database/database.ts';

export interface DueDelivery {
  readonly deliveryId: number;
  readonly sink: string;
  readonly attempts: number;
  readonly message: BridgeMessage;
}

export interface DeliveryFailure {
  readonly deliveryId: number;
  readonly attempts: number;
  readonly errorMessage: string;
  readonly nextAttemptAt: number | null;
  readonly nowMs: number;
}

export const findDueDeliveries = async (
  database: BridgeDatabase,
  nowMs: number,
  limit: number,
): Promise<Array<DueDelivery>> => {
  const rows = await database
    .selectFrom('deliveries')
    .innerJoin('events', 'events.id', 'deliveries.event_id')
    .select([
      'deliveries.id as deliveryId',
      'deliveries.sink as sink',
      'deliveries.attempts as attempts',
      'events.message_json as messageJson',
    ])
    .where('deliveries.status', '=', 'pending')
    .where('deliveries.next_attempt_at', '<=', nowMs)
    .orderBy('deliveries.next_attempt_at')
    .orderBy('deliveries.id')
    .limit(limit)
    .execute();
  return rows.flatMap(({ deliveryId, sink, attempts, messageJson }) =>
    messageJson === null
      ? []
      : [
          {
            deliveryId,
            sink,
            attempts,
            message: bridgeMessageSchema.parse(JSON.parse(messageJson)),
          },
        ],
  );
};

export const markDelivered = async (
  database: BridgeDatabase,
  deliveryId: number,
  attempts: number,
  nowMs: number,
): Promise<void> => {
  await database
    .updateTable('deliveries')
    .set({
      status: 'delivered',
      attempts,
      last_error: null,
      updated_at: new Date(nowMs).toISOString(),
    })
    .where('id', '=', deliveryId)
    .execute();
};

export const markFailed = async (
  database: BridgeDatabase,
  failure: DeliveryFailure,
): Promise<void> => {
  const { deliveryId, attempts, errorMessage, nextAttemptAt, nowMs } = failure;
  await database
    .updateTable('deliveries')
    .set({
      status: nextAttemptAt === null ? 'dead' : 'pending',
      attempts,
      last_error: errorMessage,
      next_attempt_at: nextAttemptAt ?? nowMs,
      updated_at: new Date(nowMs).toISOString(),
    })
    .where('id', '=', deliveryId)
    .execute();
};
