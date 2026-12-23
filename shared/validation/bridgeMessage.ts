import { z } from 'zod';

const PROVIDER_NAMES = ['stripe', 'square'] as const;
const MESSAGE_KINDS = ['payment_received', 'review_request'] as const;

export const bridgeMessageSchema = z.object({
  provider: z.enum(PROVIDER_NAMES),
  providerEventId: z.string().min(1),
  kind: z.enum(MESSAGE_KINDS),
  text: z.string().min(1),
  amountMinor: z.number().int().nullable(),
  currency: z.string().length(3).nullable(),
  reviewLink: z.url().nullable(),
  occurredAt: z.iso.datetime(),
});

export type BridgeMessage = z.infer<typeof bridgeMessageSchema>;
export type ProviderName = (typeof PROVIDER_NAMES)[number];
