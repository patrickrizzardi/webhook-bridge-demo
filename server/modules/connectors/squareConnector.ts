import { fail } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';
import { formatMoney } from '@shared/utils/formatMoney.ts';
import type { BridgeMessage } from '@shared/validation/bridgeMessage.ts';
import {
  SQUARE_PAYMENT_CREATED,
  squareEventEnvelopeSchema,
  squarePaymentCreatedSchema,
} from '@shared/validation/squareEvent.ts';
import type { SquarePaymentCreated } from '@shared/validation/squareEvent.ts';

import type { Connector, ConnectorFailure, ParsedEvent, WebhookRequest } from './connector.ts';
import { decodeProviderEvent } from './decodeProviderEvent.ts';
import { requireHeader } from './requireHeader.ts';
import { isValidSquareSignature, SQUARE_SIGNATURE_HEADER } from './squareSignature.ts';
import type { SquareSigningKey } from './squareSignature.ts';

const GOOGLE_REVIEW_URL = 'https://search.google.com/local/writereview';
const REVIEWABLE_PAYMENT_STATUSES = ['APPROVED', 'COMPLETED'];

export interface SquareConnectorSettings extends SquareSigningKey {
  readonly googlePlaceId: string;
}

export const buildReviewLink = (googlePlaceId: string): string =>
  `${GOOGLE_REVIEW_URL}?placeid=${encodeURIComponent(googlePlaceId)}`;

const toReviewRequest = (event: SquarePaymentCreated, reviewLink: string): BridgeMessage => {
  const { id, amount_money: amount } = event.data.object.payment;
  return {
    provider: 'square',
    providerEventId: event.event_id,
    kind: 'review_request',
    text: `Review request for Square payment ${id} (${formatMoney(amount.amount, amount.currency)}). Message to send the customer: "Thanks for visiting! If you enjoyed it, a Google review helps a lot: ${reviewLink}"`,
    amountMinor: amount.amount,
    currency: amount.currency.toUpperCase(),
    reviewLink,
    occurredAt: event.created_at,
  };
};

const handleSquareRequest = (
  settings: SquareConnectorSettings,
  { rawBody, headers }: WebhookRequest,
): Result<ParsedEvent, ConnectorFailure> => {
  const signature = requireHeader(headers, SQUARE_SIGNATURE_HEADER);
  if (!signature.ok) {
    return fail(signature.error);
  }
  if (!isValidSquareSignature(settings, rawBody, signature.value)) {
    return fail({ status: 401, error: 'invalid Square signature' });
  }
  return decodeProviderEvent(rawBody, {
    providerLabel: 'Square',
    envelopeSchema: squareEventEnvelopeSchema,
    handledType: SQUARE_PAYMENT_CREATED,
    payloadSchema: squarePaymentCreatedSchema,
    eventIdOf: (event) => event.event_id,
    toMessage: (payment) =>
      REVIEWABLE_PAYMENT_STATUSES.includes(payment.data.object.payment.status)
        ? toReviewRequest(payment, buildReviewLink(settings.googlePlaceId))
        : null,
  });
};

export const createSquareConnector = (settings: SquareConnectorSettings): Connector => ({
  provider: 'square',
  handle: async (request) => Promise.resolve(handleSquareRequest(settings, request)),
});
