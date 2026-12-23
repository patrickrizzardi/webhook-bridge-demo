import { z } from 'zod';

export const STRIPE_CHECKOUT_COMPLETED = 'checkout.session.completed';

export const stripeEventEnvelopeSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  created: z.number().int(),
});

export const stripeCheckoutCompletedSchema = stripeEventEnvelopeSchema.extend({
  data: z.object({
    object: z.object({
      id: z.string().min(1),
      amount_total: z.number().int().nullable(),
      currency: z.string().length(3).nullable(),
      customer_details: z.object({ name: z.string().nullable() }).nullable(),
    }),
  }),
});

export type StripeCheckoutCompleted = z.infer<typeof stripeCheckoutCompletedSchema>;
