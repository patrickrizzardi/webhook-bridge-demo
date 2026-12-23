import type { Result } from '@shared/utils/result.ts';
import type { BridgeMessage } from '@shared/validation/bridgeMessage.ts';

export interface Sink {
  readonly name: string;
  readonly send: (message: BridgeMessage) => Promise<Result<void, string>>;
}

export type FetchFunction = (input: string, init?: RequestInit) => Promise<Response>;

export const REQUEST_TIMEOUT_MS = 10_000;
