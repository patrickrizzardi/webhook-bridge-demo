import { createHmac, timingSafeEqual } from 'node:crypto';

export interface SquareSigningKey {
  readonly signatureKey: string;
  readonly notificationUrl: string;
}

export const SQUARE_SIGNATURE_HEADER = 'x-square-hmacsha256-signature';

export const signSquareBody = (key: SquareSigningKey, rawBody: string): string =>
  createHmac('sha256', key.signatureKey)
    .update(`${key.notificationUrl}${rawBody}`)
    .digest('base64');

export const isValidSquareSignature = (
  key: SquareSigningKey,
  rawBody: string,
  receivedSignature: string,
): boolean => {
  const expected = Buffer.from(signSquareBody(key, rawBody));
  const received = Buffer.from(receivedSignature);
  return expected.length === received.length && timingSafeEqual(expected, received);
};
