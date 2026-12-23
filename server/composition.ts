import type { Hono } from 'hono';

import type { AppConfig } from './config.ts';
import type { BridgeDatabase } from './database/database.ts';
import { createSquareConnector, createStripeConnector } from './modules/connectors/index.ts';
import type { Connector } from './modules/connectors/index.ts';
import { createDeliveryWorker } from './modules/delivery/index.ts';
import type { DeliveryPolicy, DeliveryWorker } from './modules/delivery/index.ts';
import type { Sink } from './modules/sinks/index.ts';
import { createApp } from './transport/app.ts';

export interface Bridge {
  readonly app: Hono;
  readonly worker: DeliveryWorker;
}

export interface BridgeSettings {
  readonly database: BridgeDatabase;
  readonly connectors: ReadonlyArray<Connector>;
  readonly sinks: ReadonlyArray<Sink>;
  readonly policy: DeliveryPolicy;
  readonly now: () => number;
}

export const buildConnectors = (config: AppConfig): Array<Connector> => {
  const { stripeWebhookSecret, square } = config;
  return [
    ...(stripeWebhookSecret === null ? [] : [createStripeConnector(stripeWebhookSecret)]),
    ...(square === null ? [] : [createSquareConnector(square)]),
  ];
};

export const createBridge = (settings: BridgeSettings): Bridge => {
  const { database, connectors, sinks, policy, now } = settings;
  const worker = createDeliveryWorker({ database, sinks, policy, now });
  const app = createApp({
    database,
    connectors,
    sinkNames: sinks.map((sink) => sink.name),
    worker,
    now,
  });
  return { app, worker };
};
