import type { Hono } from 'hono';

import type { BridgeDatabase } from '../../database/database.ts';
import type { DeliveryWorker } from '../../modules/delivery/index.ts';
import { listEvents, replayDeadEvent } from '../../modules/events/index.ts';
import { renderAdminPage } from './adminPage.ts';

export interface AdminRouteDependencies {
  readonly database: BridgeDatabase;
  readonly worker: DeliveryWorker;
  readonly now: () => number;
}

const EVENT_ID_PATTERN = /^[1-9]\d{0,14}$/;

export const registerAdminRoutes = (app: Hono, dependencies: AdminRouteDependencies): void => {
  const { database, worker, now } = dependencies;

  app.get('/admin', async (context) =>
    context.html(await renderAdminPage(await listEvents(database), now())),
  );

  app.post('/admin/events/:eventId/replay', async (context) => {
    const { eventId } = context.req.param();
    if (!EVENT_ID_PATTERN.test(eventId)) {
      return context.json({ error: 'event id must be a positive integer' }, 400);
    }
    const replayed = await replayDeadEvent(database, Number(eventId), now());
    if (!replayed.ok) {
      return replayed.error === 'not_found'
        ? context.json({ error: 'no such event' }, 404)
        : context.json({ error: 'only an event in the dead-letter state can be replayed' }, 409);
    }
    worker.kick();
    return context.redirect('/admin', 303);
  });
};
