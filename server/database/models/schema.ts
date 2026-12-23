import type { Generated } from 'kysely';

export type DeliveryStatus = 'pending' | 'delivered' | 'dead';

interface EventsTable {
  id: Generated<number>;
  provider: string;
  provider_event_id: string;
  event_type: string;
  message_json: string | null;
  received_at: string;
}

interface DeliveriesTable {
  id: Generated<number>;
  event_id: number;
  sink: string;
  status: DeliveryStatus;
  attempts: number;
  next_attempt_at: number;
  last_error: string | null;
  updated_at: string;
}

export interface Database {
  events: EventsTable;
  deliveries: DeliveriesTable;
}
