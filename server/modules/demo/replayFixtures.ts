import { webhookPath } from '../connectors/index.ts';
import type { SquareSigningKey } from '../connectors/index.ts';
import { signSquareFixture, signStripeFixture } from './signedRequests.ts';
import type { SignedRequest } from './signedRequests.ts';
import { DEMO_STRIPE_WEBHOOK_SECRET } from './demoSettings.ts';

const FORGED_SECRET = 'whsec_forged_by_someone_else';

export interface ReplayStep {
  readonly caption: string;
  readonly status: number;
  readonly answer: string;
}

export interface ReplayTarget {
  readonly baseUrl: string;
  readonly squareKey: SquareSigningKey;
  readonly pauseBeforeStepMs: number;
}

const readFixture = async (relativePath: string): Promise<string> =>
  Bun.file(new URL(`../../../fixtures/${relativePath}`, import.meta.url)).text();

const post = async (
  target: ReplayTarget,
  caption: string,
  path: string,
  request: SignedRequest,
): Promise<ReplayStep> => {
  await Bun.sleep(target.pauseBeforeStepMs);
  const response = await fetch(`${target.baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...request.headers },
    body: request.body,
  });
  return { caption, status: response.status, answer: await response.text() };
};

export const replayFixtures = async (target: ReplayTarget): Promise<Array<ReplayStep>> => {
  const stripePath = webhookPath('stripe');
  const squarePath = webhookPath('square');
  const checkoutOne = await readFixture('stripe/checkout-session-completed-1.json');
  const checkoutTwo = await readFixture('stripe/checkout-session-completed-2.json');
  const squarePayment = await readFixture('square/payment-created.json');
  const stripeSigned = async (body: string): Promise<SignedRequest> =>
    signStripeFixture(body, DEMO_STRIPE_WEBHOOK_SECRET);
  return [
    await post(target, 'Stripe checkout, signed', stripePath, await stripeSigned(checkoutOne)),
    await post(
      target,
      'Square payment, signed',
      squarePath,
      signSquareFixture(squarePayment, target.squareKey),
    ),
    await post(
      target,
      'Stripe checkout while the Sheets sink is down',
      stripePath,
      await stripeSigned(checkoutTwo),
    ),
    await post(
      target,
      'Same Stripe event delivered again',
      stripePath,
      await stripeSigned(checkoutOne),
    ),
    await post(
      target,
      'Forged Stripe request',
      stripePath,
      await signStripeFixture(checkoutOne.replace('4900', '1'), FORGED_SECRET),
    ),
  ];
};
