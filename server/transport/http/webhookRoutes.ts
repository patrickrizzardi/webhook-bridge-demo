import type { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import { webhookPath } from '../../modules/connectors/index.ts';
import type { Connector } from '../../modules/connectors/index.ts';
import type { DeliveryWorker } from '../../modules/delivery/index.ts';
import { ingestEvent } from '../../modules/events/index.ts';
import type { BridgeDatabase } from '../../database/database.ts';

const MAX_WEBHOOK_BODY_BYTES = 1024 * 1024;

export interface WebhookRouteDependencies {
  readonly database: BridgeDatabase;
  readonly connectors: ReadonlyArray<Connector>;
  readonly sinkNames: ReadonlyArray<string>;
  readonly worker: DeliveryWorker;
  readonly now: () => number;
}

export const registerWebhookRoutes = (app: Hono, dependencies: WebhookRouteDependencies): void => {
  const { database, connectors, sinkNames, worker, now } = dependencies;
  for (const connector of connectors) {
    app.post(
      webhookPath(connector.provider),
      bodyLimit({
        maxSize: MAX_WEBHOOK_BODY_BYTES,
        onError: (context) => context.json({ error: 'request body too large' }, 413),
      }),
      async (context) => {
        const rawBody = await context.req.text();
        const parsed = await connector.handle({ rawBody, headers: context.req.raw.headers });
        if (!parsed.ok) {
          return context.json({ error: parsed.error.error }, parsed.error.status);
        }
        const { providerEventId, eventType, message } = parsed.value;
        const ingested = await ingestEvent(database, {
          provider: connector.provider,
          providerEventId,
          eventType,
          message,
          sinkNames,
          nowMs: now(),
        });
        if (ingested.outcome === 'accepted') {
          worker.kick();
        }
        return context.json({ status: ingested.outcome }, 200);
      },
    );
  }
};
