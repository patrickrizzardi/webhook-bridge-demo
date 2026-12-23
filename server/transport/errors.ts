import type { ErrorHandler } from 'hono';

import { describeError } from '@shared/utils/result.ts';

export const handleUnexpectedError: ErrorHandler = (thrown, context) => {
  console.error(
    `unexpected error on ${context.req.method} ${context.req.path}: ${describeError(thrown)}`,
  );
  return context.json({ error: 'internal error' }, 500);
};
