import { describe, expect, test } from 'bun:test';

import { signSquareFixture, signStripeFixture } from '../modules/demo/index.ts';
import type { SignedRequest } from '../modules/demo/index.ts';
import { listEvents } from '../modules/events/index.ts';
import {
  createControlledSink,
  createTestBridge,
  postWebhook,
  signedSquare,
  signedStripe,
  squarePaymentBody,
  stripeCheckoutBody,
  TEST_SQUARE_KEY,
  TEST_STRIPE_SECRET,
} from '../__testUtils__/harness.ts';

interface ForgedCase {
  readonly name: string;
  readonly path: string;
  readonly build: () => Promise<SignedRequest>;
}

const forgedCases: ReadonlyArray<ForgedCase> = [
  {
    name: 'Stripe: signed with another secret',
    path: '/webhooks/stripe',
    build: async () => signStripeFixture(stripeCheckoutBody('evt_forged'), 'whsec_someone_else'),
  },
  {
    name: 'Stripe: no signature header',
    path: '/webhooks/stripe',
    build: async () => Promise.resolve({ headers: {}, body: stripeCheckoutBody('evt_forged') }),
  },
  {
    name: 'Stripe: body changed after signing',
    path: '/webhooks/stripe',
    build: async (): Promise<SignedRequest> => {
      const signed = await signStripeFixture(stripeCheckoutBody('evt_forged'), TEST_STRIPE_SECRET);
      return { headers: signed.headers, body: signed.body.replace('2500', '1') };
    },
  },
  {
    name: 'Square: signed with another key',
    path: '/webhooks/square',
    build: async () =>
      Promise.resolve(
        signSquareFixture(squarePaymentBody('forged'), {
          ...TEST_SQUARE_KEY,
          signatureKey: 'other',
        }),
      ),
  },
  {
    name: 'Square: no signature header',
    path: '/webhooks/square',
    build: async () => Promise.resolve({ headers: {}, body: squarePaymentBody('forged') }),
  },
  {
    name: 'Square: signed for a different notification URL',
    path: '/webhooks/square',
    build: async () =>
      Promise.resolve(
        signSquareFixture(squarePaymentBody('forged'), {
          ...TEST_SQUARE_KEY,
          notificationUrl: 'https://evil.example/webhooks/square',
        }),
      ),
  },
];

describe('webhook authenticity', () => {
  test.each(forgedCases)('High: a forged request is accepted ($name)', async ({ path, build }) => {
    const recorder = createControlledSink('recorder', 0);
    const { app, worker, database } = await createTestBridge([recorder.sink]);

    const response = await postWebhook(app, path, await build());
    await worker.idle();

    expect(response.status).toBe(401);
    expect(await listEvents(database)).toHaveLength(0);
    expect(recorder.sent).toHaveLength(0);
  });
});

describe('idempotency', () => {
  test('High: an event id delivered twice is processed twice', async () => {
    const recorder = createControlledSink('recorder', 0);
    const { app, worker, database } = await createTestBridge([recorder.sink]);
    const body = stripeCheckoutBody('evt_twice');

    const first = await postWebhook(app, '/webhooks/stripe', await signedStripe(body));
    await worker.idle();
    const second = await postWebhook(app, '/webhooks/stripe', await signedStripe(body));
    await worker.idle();

    expect(await first.json()).toEqual({ status: 'accepted' });
    expect(await second.json()).toEqual({ status: 'duplicate' });
    expect(recorder.sent).toHaveLength(1);
    expect(await listEvents(database)).toHaveLength(1);
  });

  test('High: the same id from two providers is treated as one event', async () => {
    const recorder = createControlledSink('recorder', 0);
    const { app, worker } = await createTestBridge([recorder.sink]);

    await postWebhook(app, '/webhooks/stripe', await signedStripe(stripeCheckoutBody('shared_id')));
    await postWebhook(app, '/webhooks/square', signedSquare(squarePaymentBody('shared_id')));
    await worker.idle();

    expect(recorder.sent.map((message) => message.provider)).toEqual(['stripe', 'square']);
  });
});

describe('event types and payloads', () => {
  test('Medium: an unsupported event type is acknowledged and recorded as ignored', async () => {
    const recorder = createControlledSink('recorder', 0);
    const { app, worker, database } = await createTestBridge([recorder.sink]);
    const body = JSON.stringify({ id: 'evt_other', type: 'invoice.paid', created: 1_766_484_000 });

    const response = await postWebhook(app, '/webhooks/stripe', await signedStripe(body));
    await worker.idle();

    expect(await response.json()).toEqual({ status: 'ignored' });
    expect((await listEvents(database)).map((event) => event.status)).toEqual(['ignored']);
    expect(recorder.sent).toHaveLength(0);
  });

  test('Medium: a signed but malformed payload is rejected with 400 and stored nowhere', async () => {
    const { app, database } = await createTestBridge([createControlledSink('recorder', 0).sink]);
    const body = JSON.stringify({ id: 'evt_bad', type: 'checkout.session.completed', created: 1 });

    const response = await postWebhook(app, '/webhooks/stripe', await signedStripe(body));

    expect(response.status).toBe(400);
    expect(await listEvents(database)).toHaveLength(0);
  });

  test('Medium: a correctly signed body that is not JSON is rejected with 400, not 401', async () => {
    const { app, database } = await createTestBridge([createControlledSink('recorder', 0).sink]);

    const response = await postWebhook(
      app,
      '/webhooks/stripe',
      await signedStripe('{"not":"an event"'),
    );

    expect(response.status).toBe(400);
    expect(await listEvents(database)).toHaveLength(0);
  });
});
