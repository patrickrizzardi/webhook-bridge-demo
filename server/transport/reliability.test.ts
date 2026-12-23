import { expect, test } from 'bun:test';

import { listEvents } from '../modules/events/index.ts';
import {
  createControlledSink,
  createTestBridge,
  postWebhook,
  signedStripe,
  stripeCheckoutBody,
  TEST_POLICY,
} from '../__testUtils__/harness.ts';
import type { TestBridge } from '../__testUtils__/harness.ts';

const firstEvent = async (
  bridge: TestBridge,
): Promise<Awaited<ReturnType<typeof listEvents>>[0]> => {
  const [event] = await listEvents(bridge.database);
  if (event === undefined) {
    throw new Error('expected one stored event');
  }
  return event;
};

const runDueAfter = async (bridge: TestBridge, milliseconds: number): Promise<void> => {
  bridge.clock.advance(milliseconds);
  bridge.worker.kick();
  await bridge.worker.idle();
};

test('High: a failing sink is dropped or hammered instead of retried with backoff, or resends to healthy sinks', async () => {
  const healthy = createControlledSink('healthy', 0);
  const flaky = createControlledSink('flaky', 2);
  const bridge = await createTestBridge([healthy.sink, flaky.sink]);

  await postWebhook(
    bridge.app,
    '/webhooks/stripe',
    await signedStripe(stripeCheckoutBody('evt_retry')),
  );
  await bridge.worker.idle();
  expect(flaky.attempts()).toBe(1);
  expect((await firstEvent(bridge)).status).toBe('pending');

  await runDueAfter(bridge, TEST_POLICY.baseDelayMs - 1);
  expect(flaky.attempts()).toBe(1);

  await runDueAfter(bridge, 1);
  expect(flaky.attempts()).toBe(2);

  await runDueAfter(bridge, TEST_POLICY.baseDelayMs * 2 - 1);
  expect(flaky.attempts()).toBe(2);

  await runDueAfter(bridge, 1);
  expect(flaky.attempts()).toBe(3);
  expect(flaky.sent).toHaveLength(1);
  expect(healthy.sent).toHaveLength(1);
  expect((await firstEvent(bridge)).status).toBe('processed');
});

test('High: an event that exhausts its retries is lost instead of dead-lettered, and Replay does not recover it', async () => {
  const healthy = createControlledSink('healthy', 0);
  const flaky = createControlledSink('flaky', 0);
  flaky.setFailing(true);
  const bridge = await createTestBridge([healthy.sink, flaky.sink]);

  await postWebhook(
    bridge.app,
    '/webhooks/stripe',
    await signedStripe(stripeCheckoutBody('evt_dead')),
  );
  await bridge.worker.idle();
  await runDueAfter(bridge, TEST_POLICY.baseDelayMs);
  await runDueAfter(bridge, TEST_POLICY.baseDelayMs * 2);
  const dead = await firstEvent(bridge);
  expect(dead.status).toBe('dead');
  expect(flaky.attempts()).toBe(TEST_POLICY.maxAttempts);

  await runDueAfter(bridge, TEST_POLICY.baseDelayMs * 100);
  expect(flaky.attempts()).toBe(TEST_POLICY.maxAttempts);

  flaky.setFailing(false);
  const replay = await bridge.app.request(`/admin/events/${dead.id}/replay`, { method: 'POST' });
  await bridge.worker.idle();

  expect(replay.status).toBe(303);
  expect((await firstEvent(bridge)).status).toBe('processed');
  expect(flaky.sent).toHaveLength(1);
  expect(healthy.sent).toHaveLength(1);
});

test('Medium: Replay refuses an event that is not dead-lettered or does not exist', async () => {
  const recorder = createControlledSink('recorder', 0);
  const bridge = await createTestBridge([recorder.sink]);
  await postWebhook(
    bridge.app,
    '/webhooks/stripe',
    await signedStripe(stripeCheckoutBody('evt_fine')),
  );
  await bridge.worker.idle();
  const { id } = await firstEvent(bridge);

  const processed = await bridge.app.request(`/admin/events/${id}/replay`, { method: 'POST' });
  const unknown = await bridge.app.request('/admin/events/9999/replay', { method: 'POST' });
  const malformed = await bridge.app.request('/admin/events/abc/replay', { method: 'POST' });

  expect([processed.status, unknown.status, malformed.status]).toEqual([409, 404, 400]);
  expect(recorder.sent).toHaveLength(1);
});
