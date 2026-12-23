import { z } from 'zod';

export const SQUARE_PAYMENT_CREATED = 'payment.created';

export const squareEventEnvelopeSchema = z.object({
  event_id: z.string().min(1),
  type: z.string().min(1),
  created_at: z.iso.datetime(),
});

export const squarePaymentCreatedSchema = squareEventEnvelopeSchema.extend({
  data: z.object({
    object: z.object({
      payment: z.object({
        id: z.string().min(1),
        status: z.string().min(1),
        amount_money: z.object({ amount: z.number().int(), currency: z.string().length(3) }),
      }),
    }),
  }),
});

export type SquarePaymentCreated = z.infer<typeof squarePaymentCreatedSchema>;
