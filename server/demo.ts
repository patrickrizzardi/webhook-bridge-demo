import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { buildConnectors, createBridge } from './composition.ts';
import { openDatabase } from './database/database.ts';
import {
  DEMO_DATA_DIRECTORY,
  DEMO_DEFAULT_PORT,
  DEMO_GOOGLE_PLACE_ID,
  DEMO_OUTAGE_EVENT_ID,
  DEMO_OUTAGE_FAILURES,
  DEMO_POLICY,
  DEMO_REPLAY_PAUSE_MS,
  DEMO_SQUARE_SIGNATURE_KEY,
  DEMO_STRIPE_WEBHOOK_SECRET,
  createSimulatedSheetsSink,
  replayFixtures,
} from './modules/demo/index.ts';
import { listEvents } from './modules/events/index.ts';
import { createSinks } from './modules/sinks/index.ts';

const SETTLE_POLL_MS = 200;
const SETTLE_TIMEOUT_MS = 30_000;
const DEMO_HOST = '127.0.0.1';

const port = Number(Bun.env.PORT ?? DEMO_DEFAULT_PORT);
const baseUrl = `http://${DEMO_HOST}:${port}`;
const squareSettings = {
  signatureKey: DEMO_SQUARE_SIGNATURE_KEY,
  notificationUrl: `${baseUrl}/webhooks/square`,
  googlePlaceId: DEMO_GOOGLE_PLACE_ID,
};

await rm(DEMO_DATA_DIRECTORY, { recursive: true, force: true });
await mkdir(DEMO_DATA_DIRECTORY, { recursive: true });
const database = await openDatabase(join(DEMO_DATA_DIRECTORY, 'bridge.sqlite'));
const sinks = [
  ...createSinks({
    outboxPath: join(DEMO_DATA_DIRECTORY, 'outbox.jsonl'),
    slackWebhookUrl: null,
    sheets: null,
    fetchFunction: fetch,
    now: Date.now,
  }),
  createSimulatedSheetsSink(new Map([[DEMO_OUTAGE_EVENT_ID, DEMO_OUTAGE_FAILURES]])),
];
const bridge = createBridge({
  database,
  connectors: buildConnectors({
    port,
    host: DEMO_HOST,
    dataDirectory: DEMO_DATA_DIRECTORY,
    stripeWebhookSecret: DEMO_STRIPE_WEBHOOK_SECRET,
    square: squareSettings,
    slackWebhookUrl: null,
    sheets: null,
  }),
  sinks,
  policy: DEMO_POLICY,
  now: Date.now,
});
Bun.serve({ port, hostname: DEMO_HOST, fetch: bridge.app.fetch });
bridge.worker.start();

console.log(
  `Demo bridge listening on ${baseUrl}\nReplaying bundled fixtures (signed locally, no keys):\n`,
);
for (const step of await replayFixtures({
  baseUrl,
  squareKey: squareSettings,
  pauseBeforeStepMs: DEMO_REPLAY_PAUSE_MS,
})) {
  console.log(`  ${step.status}  ${step.caption}  ${step.answer}`);
}

const deadline = Date.now() + SETTLE_TIMEOUT_MS;
let isSettled = false;
while (!isSettled && Date.now() < deadline) {
  await Bun.sleep(SETTLE_POLL_MS);
  isSettled = (await listEvents(database)).every((event) => event.status !== 'pending');
}
for (const event of await listEvents(database)) {
  const deliveries = event.deliveries
    .map((delivery) => `${delivery.sink}:${delivery.status}x${delivery.attempts}`)
    .join(' ');
  console.log(
    `  ${event.status.padEnd(9)} ${event.provider} ${event.providerEventId}  ${deliveries}`,
  );
}
console.log(
  `\n${isSettled ? 'All events processed' : 'Some events are still pending'}. Open ${baseUrl}/admin (Ctrl-C to stop).`,
);
