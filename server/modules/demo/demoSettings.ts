import type { DeliveryPolicy } from '../delivery/index.ts';

export const DEMO_STRIPE_WEBHOOK_SECRET = 'whsec_demo_local_key_not_a_secret';
export const DEMO_SQUARE_SIGNATURE_KEY = 'demo_local_square_key_not_a_secret';
export const DEMO_GOOGLE_PLACE_ID = 'DEMO_PLACE_ID';
export const DEMO_DEFAULT_PORT = 3000;
export const DEMO_DATA_DIRECTORY = './data/demo';

export const DEMO_POLICY: DeliveryPolicy = {
  maxAttempts: 5,
  baseDelayMs: 1000,
  pollIntervalMs: 250,
};

export const DEMO_OUTAGE_EVENT_ID = 'evt_demo_stripe_2';
export const DEMO_OUTAGE_FAILURES = 2;
export const DEMO_REPLAY_PAUSE_MS = 1200;
