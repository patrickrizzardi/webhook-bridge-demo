import { expect, test } from 'bun:test';
import fc from 'fast-check';

import { assertProperty } from '@shared/utils/assertProperty.ts';

import { isValidSquareSignature, signSquareBody } from './squareSignature.ts';

const key = {
  signatureKey: 'property_test_key',
  notificationUrl: 'http://localhost/webhooks/square',
};

test('High: a Square signature accepts a changed body or rejects the genuine one', () => {
  assertProperty(
    fc.property(fc.string(), fc.string(), (body, otherBody) => {
      const signature = signSquareBody(key, body);
      const genuineAccepted = isValidSquareSignature(key, body, signature);
      const changedAccepted = isValidSquareSignature(key, otherBody, signature);
      return genuineAccepted && (body === otherBody || !changedAccepted);
    }),
  );
});

test('High: a Square signature of the wrong length is a crash instead of a rejection', () => {
  expect(isValidSquareSignature(key, '{}', '')).toBe(false);
  expect(isValidSquareSignature(key, '{}', 'x'.repeat(500))).toBe(false);
});
