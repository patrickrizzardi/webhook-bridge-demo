import { describeError, fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import { REQUEST_TIMEOUT_MS } from './sink.ts';
import type { FetchFunction } from './sink.ts';

export interface JsonRequest {
  readonly url: string;
  readonly headers?: Record<string, string>;
  readonly body: string;
  readonly contentType: string;
}

export const postBody = async (
  fetchFunction: FetchFunction,
  request: JsonRequest,
): Promise<Result<string, string>> => {
  const { url, headers, body, contentType } = request;
  try {
    const response = await fetchFunction(url, {
      method: 'POST',
      headers: { 'content-type': contentType, ...headers },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const responseText = await response.text();
    return response.ok
      ? succeed(responseText)
      : fail(`${new URL(url).host} answered ${response.status}: ${responseText.slice(0, 200)}`);
  } catch (thrown) {
    return fail(`${new URL(url).host} unreachable: ${describeError(thrown)}`);
  }
};
