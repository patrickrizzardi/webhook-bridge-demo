import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { buildConnectors, createBridge } from './composition.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './database/database.ts';
import { PRODUCTION_POLICY } from './modules/delivery/index.ts';
import { createSinks } from './modules/sinks/index.ts';

const loaded = loadConfig(Bun.env);
if (!loaded.ok) {
  console.error(`Cannot start: ${loaded.error}`);
  process.exit(1);
}
const config = loaded.value;

await mkdir(config.dataDirectory, { recursive: true });
const database = await openDatabase(join(config.dataDirectory, 'bridge.sqlite'));
const sinks = createSinks({
  outboxPath: join(config.dataDirectory, 'outbox.jsonl'),
  slackWebhookUrl: config.slackWebhookUrl,
  sheets: config.sheets,
  fetchFunction: fetch,
  now: Date.now,
});
const connectors = buildConnectors(config);
const bridge = createBridge({
  database,
  connectors,
  sinks,
  policy: PRODUCTION_POLICY,
  now: Date.now,
});

Bun.serve({ port: config.port, hostname: config.host, fetch: bridge.app.fetch });
bridge.worker.start();
console.log(
  `Webhook bridge on http://${config.host}:${config.port}. Connectors: ${connectors.map((connector) => connector.provider).join(', ')}. Sinks: ${sinks.map((sink) => sink.name).join(', ')}. Admin: /admin`,
);
