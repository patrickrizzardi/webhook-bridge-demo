import type { BridgeDatabase } from '../../database/database.ts';
import type { DeliveryStatus } from '../../database/models/schema.ts';

type EventStatus = 'pending' | 'processed' | 'dead' | 'ignored';

export interface DeliverySummary {
  readonly sink: string;
  readonly status: DeliveryStatus;
  readonly attempts: number;
  readonly lastError: string | null;
  readonly nextAttemptAt: number;
}

export interface EventSummary {
  readonly id: number;
  readonly provider: string;
  readonly providerEventId: string;
  readonly eventType: string;
  readonly receivedAt: string;
  readonly status: EventStatus;
  readonly deliveries: Array<DeliverySummary>;
}

const LISTED_EVENT_LIMIT = 200;

const deriveEventStatus = (deliveries: ReadonlyArray<DeliverySummary>): EventStatus => {
  if (deliveries.length === 0) {
    return 'ignored';
  }
  if (deliveries.some((delivery) => delivery.status === 'dead')) {
    return 'dead';
  }
  return deliveries.every((delivery) => delivery.status === 'delivered') ? 'processed' : 'pending';
};

export const listEvents = async (database: BridgeDatabase): Promise<Array<EventSummary>> => {
  const events = await database
    .selectFrom('events')
    .select(['id', 'provider', 'provider_event_id', 'event_type', 'received_at'])
    .orderBy('id', 'desc')
    .limit(LISTED_EVENT_LIMIT)
    .execute();
  if (events.length === 0) {
    return [];
  }
  const deliveries = await database
    .selectFrom('deliveries')
    .select(['event_id', 'sink', 'status', 'attempts', 'last_error', 'next_attempt_at'])
    .where(
      'event_id',
      'in',
      events.map((event) => event.id),
    )
    .orderBy('id')
    .execute();
  return events.map((event) => {
    const eventDeliveries = deliveries
      .filter((delivery) => delivery.event_id === event.id)
      .map((delivery): DeliverySummary => ({
        sink: delivery.sink,
        status: delivery.status,
        attempts: delivery.attempts,
        lastError: delivery.last_error,
        nextAttemptAt: delivery.next_attempt_at,
      }));
    return {
      id: event.id,
      provider: event.provider,
      providerEventId: event.provider_event_id,
      eventType: event.event_type,
      receivedAt: event.received_at,
      status: deriveEventStatus(eventDeliveries),
      deliveries: eventDeliveries,
    };
  });
};
