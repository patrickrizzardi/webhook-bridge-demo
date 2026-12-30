import Stripe from 'stripe';

import { describeError, fail } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';
import { formatMoney } from '@shared/utils/formatMoney.ts';
import type { BridgeMessage } from '@shared/validation/bridgeMessage.ts';
import {
  STRIPE_CHECKOUT_COMPLETED,
  stripeCheckoutCompletedSchema,
  stripeEventEnvelopeSchema,
} from '@shared/validation/stripeEvent.ts';
import type { StripeCheckoutCompleted } from '@shared/validation/stripeEvent.ts';

import type { Connector, ConnectorFailure, ParsedEvent } from './connector.ts';
import { decodeProviderEvent } from './decodeProviderEvent.ts';
import { INVALID_JSON_BODY_MESSAGE } from './parseJsonBody.ts';
import { requireHeader } from './requireHeader.ts';

export const STRIPE_SIGNATURE_HEADER = 'stripe-signature';
const MILLISECONDS_PER_SECOND = 1000;

const toBridgeMessage = (event: StripeCheckoutCompleted): BridgeMessage => {
  const { amount_total: amountMinor, currency, customer_details: customer } = event.data.object;
  const amountText =
    amountMinor === null || currency === null ? '' : ` of ${formatMoney(amountMinor, currency)}`;
  const customerName = customer?.name ?? null;
  const customerText = customerName === null ? '' : ` from ${customerName}`;
  return {
    provider: 'stripe',
    providerEventId: event.id,
    kind: 'payment_received',
    text: `Payment${amountText} received${customerText} (Stripe checkout ${event.data.object.id})`,
    amountMinor,
    currency: currency?.toUpperCase() ?? null,
    reviewLink: null,
    occurredAt: new Date(event.created * MILLISECONDS_PER_SECOND).toISOString(),
  };
};

export const createStripeConnector = (webhookSecret: string): Connector => ({
  provider: 'stripe',
  handle: async ({ rawBody, headers }): Promise<Result<ParsedEvent, ConnectorFailure>> => {
    const signature = requireHeader(headers, STRIPE_SIGNATURE_HEADER);
    if (!signature.ok) {
      return fail(signature.error);
    }
    try {
      await Stripe.webhooks.constructEventAsync(rawBody, signature.value, webhookSecret);
    } catch (thrown) {
      if (!(thrown instanceof Stripe.errors.StripeSignatureVerificationError)) {
        return fail({ status: 400, error: INVALID_JSON_BODY_MESSAGE });
      }
      return fail({
        status: 401,
        error: `invalid Stripe signature: ${describeError(thrown).split('\n')[0]}`,
      });
    }
    return decodeProviderEvent(rawBody, {
      providerLabel: 'Stripe',
      envelopeSchema: stripeEventEnvelopeSchema,
      handledType: STRIPE_CHECKOUT_COMPLETED,
      payloadSchema: stripeCheckoutCompletedSchema,
      eventIdOf: (event) => event.id,
      toMessage: toBridgeMessage,
    });
  },
});
