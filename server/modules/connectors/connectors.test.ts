import { expect, test } from 'bun:test';

import { buildReviewLink, createSquareConnector } from './index.ts';
import { signSquareBody } from './squareSignature.ts';

const settings = {
  signatureKey: 'key',
  notificationUrl: 'http://localhost/webhooks/square',
  googlePlaceId: 'ChIJ abc/123',
};

test('Medium: a Square payment becomes a review request carrying the Google review link', async () => {
  const rawBody = JSON.stringify({
    type: 'payment.created',
    event_id: 'evt_1',
    created_at: '2026-12-23T10:15:00.000Z',
    data: {
      object: {
        payment: {
          id: 'pay_1',
          status: 'COMPLETED',
          amount_money: { amount: 1850, currency: 'USD' },
        },
      },
    },
  });
  const headers = new Headers({
    'x-square-hmacsha256-signature': signSquareBody(settings, rawBody),
  });

  const result = await createSquareConnector(settings).handle({ rawBody, headers });

  const expectedLink = 'https://search.google.com/local/writereview?placeid=ChIJ%20abc%2F123';
  expect(buildReviewLink(settings.googlePlaceId)).toBe(expectedLink);
  expect(result.ok && result.value.message?.kind).toBe('review_request');
  expect(result.ok && result.value.message?.reviewLink).toBe(expectedLink);
  expect(result.ok && result.value.message?.text).toContain(expectedLink);
});
