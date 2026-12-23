import Stripe from 'stripe';

import {
  signSquareBody,
  SQUARE_SIGNATURE_HEADER,
  STRIPE_SIGNATURE_HEADER,
} from '../connectors/index.ts';
import type { SquareSigningKey } from '../connectors/index.ts';

export interface SignedRequest {
  readonly headers: Record<string, string>;
  readonly body: string;
}

export const signStripeFixture = async (
  body: string,
  webhookSecret: string,
): Promise<SignedRequest> => ({
  headers: {
    [STRIPE_SIGNATURE_HEADER]: await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: body,
      secret: webhookSecret,
    }),
  },
  body,
});

export const signSquareFixture = (body: string, key: SquareSigningKey): SignedRequest => ({
  headers: { [SQUARE_SIGNATURE_HEADER]: signSquareBody(key, body) },
  body,
});
