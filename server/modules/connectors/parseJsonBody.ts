import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import type { ConnectorFailure } from './connector.ts';

export const INVALID_JSON_BODY_MESSAGE = 'request body is not valid JSON';

export const parseJsonBody = (rawBody: string): Result<unknown, ConnectorFailure> => {
  try {
    return succeed(JSON.parse(rawBody));
  } catch {
    return fail({ status: 400, error: INVALID_JSON_BODY_MESSAGE });
  }
};
