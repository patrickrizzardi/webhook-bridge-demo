import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import type { ConnectorFailure } from './connector.ts';

export const requireHeader = (
  headers: Headers,
  headerName: string,
): Result<string, ConnectorFailure> => {
  const value = headers.get(headerName);
  if (value === null) {
    return fail({ status: 401, error: `missing ${headerName} header` });
  }
  return succeed(value);
};
