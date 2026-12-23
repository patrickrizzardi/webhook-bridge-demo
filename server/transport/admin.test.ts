import { expect, test } from 'bun:test';

import {
  DEMO_OUTAGE_EVENT_ID,
  DEMO_OUTAGE_FAILURES,
  replayFixtures,
  createSimulatedSheetsSink,
} from '../modules/demo/index.ts';
import { listEvents } from '../modules/events/index.ts';
import {
  createControlledSink,
  createTestBridge,
  postWebhook,
  signedStripe,
  TEST_SQUARE_KEY,
} from '../__testUtils__/harness.ts';

const SETTLE_DEADLINE_MS = 15_000;
const SETTLE_POLL_MS = 20;

test('Medium: the bundled demo fixtures end up processed on the admin page, the forged one rejected', async () => {
  const fastPolicy = { maxAttempts: 5, baseDelayMs: 20, pollIntervalMs: 10 };
  const bridge = await createTestBridge(
    [
      createControlledSink('recorder', 0).sink,
      createSimulatedSheetsSink(new Map([[DEMO_OUTAGE_EVENT_ID, DEMO_OUTAGE_FAILURES]])),
    ],
    fastPolicy,
    Date.now,
  );
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: bridge.app.fetch });
  const stopWorker = bridge.worker.start();
  try {
    const steps = await replayFixtures({
      baseUrl: `http://127.0.0.1:${server.port}`,
      squareKey: TEST_SQUARE_KEY,
      pauseBeforeStepMs: 0,
    });
    expect(steps.map((step) => step.status)).toEqual([200, 200, 200, 200, 401]);

    const deadline = Date.now() + SETTLE_DEADLINE_MS;
    while (Date.now() < deadline) {
      const events = await listEvents(bridge.database);
      if (events.length === 3 && events.every((event) => event.status === 'processed')) {
        break;
      }
      await Bun.sleep(SETTLE_POLL_MS);
    }

    const page = await (await bridge.app.request('/admin')).text();
    expect(page.match(/class="badge processed"/g)).toHaveLength(3);
    expect(page).not.toContain('class="badge pending"');
    expect(page).not.toContain('class="badge dead"');
  } finally {
    stopWorker();
    await server.stop(true);
  }
});

test('High: provider-controlled text is rendered as markup on the admin page', async () => {
  const bridge = await createTestBridge([createControlledSink('recorder', 0).sink]);
  const markup = '<img src=x onerror=alert(1)>';
  const body = JSON.stringify({ id: 'evt_markup', type: markup, created: 1_766_484_000 });

  await postWebhook(bridge.app, '/webhooks/stripe', await signedStripe(body));
  const page = await (await bridge.app.request('/admin')).text();

  expect(page).toContain('evt_markup');
  expect(page).not.toContain(markup);
});
