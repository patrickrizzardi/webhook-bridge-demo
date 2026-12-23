import Stripe from 'stripe';

import { describeError, fail, succeed } from '@shared/utils/result.ts';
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
import { parseJsonBody } from './parseJsonBody.ts';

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
    const signature = headers.get(STRIPE_SIGNATURE_HEADER);
    if (signature === null) {
      return fail({ status: 401, error: `missing ${STRIPE_SIGNATURE_HEADER} header` });
    }
    try {
      await Stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret);
    } catch (thrown) {
      if (!(thrown instanceof Stripe.errors.StripeSignatureVerificationError)) {
        return fail({ status: 400, error: 'request body is not valid JSON' });
      }
      return fail({
        status: 401,
        error: `invalid Stripe signature: ${describeError(thrown).split('\n')[0]}`,
      });
    }
    const body = parseJsonBody(rawBody);
    if (!body.ok) {
      return fail(body.error);
    }
    const envelope = stripeEventEnvelopeSchema.safeParse(body.value);
    if (!envelope.success) {
      return fail({ status: 400, error: `not a Stripe event: ${envelope.error.message}` });
    }
    if (envelope.data.type !== STRIPE_CHECKOUT_COMPLETED) {
      return succeed({
        providerEventId: envelope.data.id,
        eventType: envelope.data.type,
        message: null,
      });
    }
    const checkout = stripeCheckoutCompletedSchema.safeParse(body.value);
    if (!checkout.success) {
      return fail({
        status: 400,
        error: `invalid ${STRIPE_CHECKOUT_COMPLETED} payload: ${checkout.error.message}`,
      });
    }
    return succeed({
      providerEventId: checkout.data.id,
      eventType: checkout.data.type,
      message: toBridgeMessage(checkout.data),
    });
  },
});
