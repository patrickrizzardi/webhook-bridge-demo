import { fail, succeed } from '@shared/utils/result.ts';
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
import { parseJsonBody } from './parseJsonBody.ts';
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
  const signature = headers.get(SQUARE_SIGNATURE_HEADER);
  if (signature === null) {
    return fail({ status: 401, error: `missing ${SQUARE_SIGNATURE_HEADER} header` });
  }
  if (!isValidSquareSignature(settings, rawBody, signature)) {
    return fail({ status: 401, error: 'invalid Square signature' });
  }
  const body = parseJsonBody(rawBody);
  if (!body.ok) {
    return fail(body.error);
  }
  const envelope = squareEventEnvelopeSchema.safeParse(body.value);
  if (!envelope.success) {
    return fail({ status: 400, error: `not a Square event: ${envelope.error.message}` });
  }
  if (envelope.data.type !== SQUARE_PAYMENT_CREATED) {
    return succeed({
      providerEventId: envelope.data.event_id,
      eventType: envelope.data.type,
      message: null,
    });
  }
  const payment = squarePaymentCreatedSchema.safeParse(body.value);
  if (!payment.success) {
    return fail({
      status: 400,
      error: `invalid ${SQUARE_PAYMENT_CREATED} payload: ${payment.error.message}`,
    });
  }
  const isReviewable = REVIEWABLE_PAYMENT_STATUSES.includes(
    payment.data.data.object.payment.status,
  );
  return succeed({
    providerEventId: payment.data.event_id,
    eventType: payment.data.type,
    message: isReviewable
      ? toReviewRequest(payment.data, buildReviewLink(settings.googlePlaceId))
      : null,
  });
};

export const createSquareConnector = (settings: SquareConnectorSettings): Connector => ({
  provider: 'square',
  handle: async (request) => Promise.resolve(handleSquareRequest(settings, request)),
});
