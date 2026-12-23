import { expect, test } from 'bun:test';

import type { BridgeMessage } from '@shared/validation/bridgeMessage.ts';

import { createSheetsSink } from './sheetsSink.ts';
import { createSlackSink } from './slackSink.ts';
import type { FetchFunction } from './sink.ts';

const message: BridgeMessage = {
  provider: 'stripe',
  providerEventId: 'evt_1',
  kind: 'payment_received',
  text: 'Payment of $25.00 received',
  amountMinor: 2500,
  currency: 'USD',
  reviewLink: null,
  occurredAt: '2026-12-23T10:00:00.000Z',
};

interface RecordedRequest {
  readonly url: string;
  readonly headers: Headers;
  readonly body: string;
}

const recordingFetch = (
  answer: (url: string) => Response,
): { readonly fetchFunction: FetchFunction; readonly requests: Array<RecordedRequest> } => {
  const requests: Array<RecordedRequest> = [];
  const fetchFunction: FetchFunction = async (url, init) => {
    requests.push({
      url,
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return Promise.resolve(answer(url));
  };
  return { fetchFunction, requests };
};

test('Medium: the Slack sink posts the message text to the webhook and reports a non-2xx answer', async () => {
  const ok = recordingFetch(() => new Response('ok'));
  const down = recordingFetch(() => new Response('server error', { status: 500 }));
  const webhookUrl = 'https://hooks.slack.test/services/T000/B000/secret';

  const sent = await createSlackSink(webhookUrl, ok.fetchFunction).send(message);
  const failed = await createSlackSink(webhookUrl, down.fetchFunction).send(message);

  expect(sent.ok).toBe(true);
  expect(ok.requests[0]?.url).toBe(webhookUrl);
  expect(JSON.parse(ok.requests[0]?.body ?? '{}')).toEqual({ text: message.text });
  const failureText = failed.ok ? '' : failed.error;
  expect(failureText).toContain('500');
  expect(failureText).not.toContain('secret');
});

test('Medium: the Sheets sink signs a Google JWT with the service account and appends a row', async () => {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey)).toString(
    'base64',
  );
  const serviceAccount = {
    client_email: 'bridge@project.iam.gserviceaccount.test',
    private_key: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----\n`,
    token_uri: 'https://oauth2.google.test/token',
  };
  const { fetchFunction, requests } = recordingFetch((url) =>
    url === serviceAccount.token_uri
      ? Response.json({ access_token: 'token-abc', expires_in: 3600 })
      : Response.json({ updates: { updatedRows: 1 } }),
  );
  const sink = createSheetsSink({
    serviceAccount,
    sheetId: 'sheet-123',
    fetchFunction,
    now: () => 1_766_484_000_000,
  });

  const first = await sink.send(message);
  const second = await sink.send(message);

  expect([first.ok, second.ok]).toEqual([true, true]);
  const tokenRequests = requests.filter((request) => request.url === serviceAccount.token_uri);
  expect(tokenRequests).toHaveLength(1);
  const assertion = new URLSearchParams(tokenRequests[0]?.body).get('assertion') ?? '';
  const [header = '', claims = '', signature = ''] = assertion.split('.');
  const isSignatureValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    keyPair.publicKey,
    Buffer.from(signature, 'base64url'),
    new TextEncoder().encode(`${header}.${claims}`),
  );
  expect(isSignatureValid).toBe(true);
  expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({
    iss: serviceAccount.client_email,
    aud: serviceAccount.token_uri,
  });
  const appends = requests.filter((request) =>
    request.url.includes('/spreadsheets/sheet-123/values/'),
  );
  expect(appends).toHaveLength(2);
  expect(appends[0]?.headers.get('authorization')).toBe('Bearer token-abc');
  expect(JSON.parse(appends[0]?.body ?? '{}')).toEqual({
    values: [
      [message.occurredAt, 'stripe', 'evt_1', 'payment_received', 2500, 'USD', message.text],
    ],
  });
});
