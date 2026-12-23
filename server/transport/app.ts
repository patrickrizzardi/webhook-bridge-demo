import { Hono } from 'hono';

import { handleUnexpectedError } from './errors.ts';
import { registerAdminRoutes } from './http/adminRoutes.ts';
import { registerWebhookRoutes } from './http/webhookRoutes.ts';
import type { WebhookRouteDependencies } from './http/webhookRoutes.ts';

export const createApp = (dependencies: WebhookRouteDependencies): Hono => {
  const app = new Hono();
  app.onError(handleUnexpectedError);
  app.get('/health', (context) => context.json({ ok: true }));
  registerWebhookRoutes(app, dependencies);
  registerAdminRoutes(app, dependencies);
  return app;
};
