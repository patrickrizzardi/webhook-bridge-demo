import { describe, expect, test } from 'bun:test';

import { loadConfig } from './config.ts';

const serviceAccountJson = JSON.stringify({
  client_email: 'bridge@project.iam.gserviceaccount.test',
  private_key: 'key',
  token_uri: 'https://oauth2.google.test/token',
});

describe('configuration', () => {
  test.each([
    {
      name: 'no connector at all',
      environment: {},
      expected: 'no connector is configured',
    },
    {
      name: 'a Square key without its URL and place id',
      environment: { SQUARE_SIGNATURE_KEY: 'key' },
      expected: 'SQUARE_NOTIFICATION_URL, GOOGLE_PLACE_ID',
    },
    {
      name: 'a service account without a sheet id',
      environment: {
        STRIPE_WEBHOOK_SECRET: 'whsec_x',
        GOOGLE_SERVICE_ACCOUNT_JSON: serviceAccountJson,
      },
      expected: 'GOOGLE_SHEET_ID',
    },
    {
      name: 'a service account that is not a key file',
      environment: {
        STRIPE_WEBHOOK_SECRET: 'whsec_x',
        GOOGLE_SERVICE_ACCOUNT_JSON: '{}',
        GOOGLE_SHEET_ID: 'sheet',
      },
      expected: 'GOOGLE_SERVICE_ACCOUNT_JSON',
    },
  ])(
    'Medium: a half-set or missing credential starts the bridge anyway ($name)',
    ({ environment, expected }) => {
      const loaded = loadConfig(environment);

      expect(loaded.ok ? '' : loaded.error).toContain(expected);
    },
  );

  test('Medium: a sink turns on because its credential is present, with no on/off variable', () => {
    const off = loadConfig({ STRIPE_WEBHOOK_SECRET: 'whsec_x' });
    const on = loadConfig({
      STRIPE_WEBHOOK_SECRET: 'whsec_x',
      SLACK_WEBHOOK_URL: 'https://hooks.slack.test/services/x',
      GOOGLE_SERVICE_ACCOUNT_JSON: serviceAccountJson,
      GOOGLE_SHEET_ID: 'sheet',
    });

    expect(off.ok && [off.value.slackWebhookUrl, off.value.sheets]).toEqual([null, null]);
    expect(on.ok && on.value.slackWebhookUrl).toBe('https://hooks.slack.test/services/x');
    expect(on.ok && on.value.sheets?.sheetId).toBe('sheet');
  });
});
