import type { Hono } from 'hono';

import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';
import type { BridgeMessage } from '@shared/validation/bridgeMessage.ts';

import { createBridge } from '../composition.ts';
import { openDatabase } from '../database/database.ts';
import type { BridgeDatabase } from '../database/database.ts';
import { createSquareConnector, createStripeConnector } from '../modules/connectors/index.ts';
import type { DeliveryPolicy, DeliveryWorker } from '../modules/delivery/index.ts';
import {
  DEMO_SQUARE_SIGNATURE_KEY,
  DEMO_STRIPE_WEBHOOK_SECRET,
  signSquareFixture,
  signStripeFixture,
} from '../modules/demo/index.ts';
import type { SignedRequest } from '../modules/demo/index.ts';
import type { Sink } from '../modules/sinks/index.ts';

export const TEST_STRIPE_SECRET = DEMO_STRIPE_WEBHOOK_SECRET;
export const TEST_SQUARE_KEY = {
  signatureKey: DEMO_SQUARE_SIGNATURE_KEY,
  notificationUrl: 'http://127.0.0.1:3000/webhooks/square',
};
const TEST_PLACE_ID = 'ChIJtestplace';
export const TEST_POLICY: DeliveryPolicy = {
  maxAttempts: 3,
  baseDelayMs: 1000,
  pollIntervalMs: 10,
};

interface FakeClock {
  readonly now: () => number;
  readonly advance: (milliseconds: number) => void;
}

export interface ControlledSink {
  readonly sink: Sink;
  readonly sent: Array<BridgeMessage>;
  readonly setFailing: (isFailing: boolean) => void;
  readonly attempts: () => number;
}

export interface TestBridge {
  readonly app: Hono;
  readonly worker: DeliveryWorker;
  readonly database: BridgeDatabase;
  readonly clock: FakeClock;
}

const createFakeClock = (startMs: number): FakeClock => {
  let currentMs = startMs;
  return {
    now: () => currentMs,
    advance: (milliseconds): void => {
      currentMs += milliseconds;
    },
  };
};

export const createControlledSink = (
  name: string,
  failuresBeforeSuccess: number,
): ControlledSink => {
  const sent: Array<BridgeMessage> = [];
  let attemptCount = 0;
  let remainingFailures = failuresBeforeSuccess;
  let isFailing = false;
  return {
    sent,
    setFailing: (nextIsFailing): void => {
      isFailing = nextIsFailing;
    },
    attempts: () => attemptCount,
    sink: {
      name,
      send: async (message): Promise<Result<void, string>> => {
        attemptCount += 1;
        if (isFailing || remainingFailures > 0) {
          remainingFailures = Math.max(0, remainingFailures - 1);
          return Promise.resolve(fail(`${name} is down`));
        }
        sent.push(message);
        return Promise.resolve(succeed(undefined));
      },
    },
  };
};

export const createTestBridge = async (
  sinks: ReadonlyArray<Sink>,
  policy: DeliveryPolicy = TEST_POLICY,
  now?: () => number,
): Promise<TestBridge> => {
  const database = await openDatabase(':memory:');
  const clock = createFakeClock(Date.parse('2026-12-23T12:00:00.000Z'));
  const { app, worker } = createBridge({
    database,
    connectors: [
      createStripeConnector(TEST_STRIPE_SECRET),
      createSquareConnector({ ...TEST_SQUARE_KEY, googlePlaceId: TEST_PLACE_ID }),
    ],
    sinks,
    policy,
    now: now ?? clock.now,
  });
  return { app, worker, database, clock };
};

export const stripeCheckoutBody = (eventId: string, customerName = 'Test Customer'): string =>
  JSON.stringify({
    id: eventId,
    object: 'event',
    created: 1_766_484_000,
    type: 'checkout.session.completed',
    data: {
      object: {
        id: `cs_${eventId}`,
        amount_total: 2500,
        currency: 'usd',
        customer_details: { name: customerName },
      },
    },
  });

export const squarePaymentBody = (eventId: string, status = 'COMPLETED'): string =>
  JSON.stringify({
    type: 'payment.created',
    event_id: eventId,
    created_at: '2026-12-23T10:15:00.000Z',
    data: {
      object: {
        payment: {
          id: `pay_${eventId}`,
          status,
          amount_money: { amount: 1850, currency: 'USD' },
        },
      },
    },
  });

export const postWebhook = async (
  app: Hono,
  path: string,
  request: SignedRequest,
): Promise<Response> =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...request.headers },
    body: request.body,
  });

const signedStripe = async (body: string): Promise<SignedRequest> =>
  signStripeFixture(body, TEST_STRIPE_SECRET);

export const signedSquare = (body: string): SignedRequest =>
  signSquareFixture(body, TEST_SQUARE_KEY);

export const postSignedStripe = async (app: Hono, body: string): Promise<Response> =>
  postWebhook(app, '/webhooks/stripe', await signedStripe(body));
