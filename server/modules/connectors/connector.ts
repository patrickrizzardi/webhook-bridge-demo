import type { Result } from '@shared/utils/result.ts';
import type { BridgeMessage, ProviderName } from '@shared/validation/bridgeMessage.ts';

export interface ParsedEvent {
  readonly providerEventId: string;
  readonly eventType: string;
  readonly message: BridgeMessage | null;
}

export interface ConnectorFailure {
  readonly status: 400 | 401;
  readonly error: string;
}

export interface WebhookRequest {
  readonly rawBody: string;
  readonly headers: Headers;
}

export interface Connector {
  readonly provider: ProviderName;
  readonly handle: (request: WebhookRequest) => Promise<Result<ParsedEvent, ConnectorFailure>>;
}

export const webhookPath = (provider: ProviderName): string => `/webhooks/${provider}`;
