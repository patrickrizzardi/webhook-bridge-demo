import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import type { ConnectorFailure } from './connector.ts';

export const parseJsonBody = (rawBody: string): Result<unknown, ConnectorFailure> => {
  try {
    return succeed(JSON.parse(rawBody));
  } catch {
    return fail({ status: 400, error: 'request body is not valid JSON' });
  }
};
