import type { BridgeMessage, ProviderName } from '@shared/validation/bridgeMessage.ts';

import type { BridgeDatabase } from '../../database/database.ts';

export interface IngestInput {
  readonly provider: ProviderName;
  readonly providerEventId: string;
  readonly eventType: string;
  readonly message: BridgeMessage | null;
  readonly sinkNames: ReadonlyArray<string>;
  readonly nowMs: number;
}

export type IngestOutcome =
  | { readonly outcome: 'duplicate' }
  | { readonly outcome: 'ignored'; readonly eventId: number }
  | { readonly outcome: 'accepted'; readonly eventId: number };

export const ingestEvent = async (
  database: BridgeDatabase,
  input: IngestInput,
): Promise<IngestOutcome> => {
  const { provider, providerEventId, eventType, message, sinkNames, nowMs } = input;
  const timestamp = new Date(nowMs).toISOString();
  return database.transaction().execute(async (transaction) => {
    const inserted = await transaction
      .insertInto('events')
      .values({
        provider,
        provider_event_id: providerEventId,
        event_type: eventType,
        message_json: message === null ? null : JSON.stringify(message),
        received_at: timestamp,
      })
      .onConflict((conflict) => conflict.columns(['provider', 'provider_event_id']).doNothing())
      .returning('id')
      .executeTakeFirst();
    if (inserted === undefined) {
      return { outcome: 'duplicate' };
    }
    if (message === null) {
      return { outcome: 'ignored', eventId: inserted.id };
    }
    await transaction
      .insertInto('deliveries')
      .values(
        sinkNames.map((sink) => ({
          event_id: inserted.id,
          sink,
          status: 'pending' as const,
          attempts: 0,
          next_attempt_at: nowMs,
          last_error: null,
          updated_at: timestamp,
        })),
      )
      .execute();
    return { outcome: 'accepted', eventId: inserted.id };
  });
};
