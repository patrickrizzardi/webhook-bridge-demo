import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';
import type { BridgeMessage } from '@shared/validation/bridgeMessage.ts';
import type { z } from 'zod';

import type { ConnectorFailure, ParsedEvent } from './connector.ts';
import { parseJsonBody } from './parseJsonBody.ts';

export interface ProviderEventDecoder<Envelope extends { type: string }, Payload extends Envelope> {
  readonly providerLabel: string;
  readonly envelopeSchema: z.ZodType<Envelope>;
  readonly handledType: string;
  readonly payloadSchema: z.ZodType<Payload>;
  readonly eventIdOf: (envelope: Envelope) => string;
  readonly toMessage: (payload: Payload) => BridgeMessage | null;
}

export const decodeProviderEvent = <Envelope extends { type: string }, Payload extends Envelope>(
  rawBody: string,
  decoder: ProviderEventDecoder<Envelope, Payload>,
): Result<ParsedEvent, ConnectorFailure> => {
  const body = parseJsonBody(rawBody);
  if (!body.ok) {
    return fail(body.error);
  }
  const envelope = decoder.envelopeSchema.safeParse(body.value);
  if (!envelope.success) {
    return fail({
      status: 400,
      error: `not a ${decoder.providerLabel} event: ${envelope.error.message}`,
    });
  }
  if (envelope.data.type !== decoder.handledType) {
    return succeed({
      providerEventId: decoder.eventIdOf(envelope.data),
      eventType: envelope.data.type,
      message: null,
    });
  }
  const payload = decoder.payloadSchema.safeParse(body.value);
  if (!payload.success) {
    return fail({
      status: 400,
      error: `invalid ${decoder.handledType} payload: ${payload.error.message}`,
    });
  }
  return succeed({
    providerEventId: decoder.eventIdOf(payload.data),
    eventType: payload.data.type,
    message: decoder.toMessage(payload.data),
  });
};
