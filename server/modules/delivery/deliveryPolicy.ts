export interface DeliveryPolicy {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly pollIntervalMs: number;
}

export const PRODUCTION_POLICY: DeliveryPolicy = {
  maxAttempts: 6,
  baseDelayMs: 30_000,
  pollIntervalMs: 5000,
};

export const backoffDelayMs = (policy: DeliveryPolicy, failedAttempts: number): number =>
  policy.baseDelayMs * 2 ** (failedAttempts - 1);
