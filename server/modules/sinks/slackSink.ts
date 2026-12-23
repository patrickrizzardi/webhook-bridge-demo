import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import { postBody } from './postJson.ts';
import type { FetchFunction, Sink } from './sink.ts';

export const createSlackSink = (webhookUrl: string, fetchFunction: FetchFunction): Sink => ({
  name: 'slack',
  send: async (message): Promise<Result<void, string>> => {
    const result = await postBody(fetchFunction, {
      url: webhookUrl,
      body: JSON.stringify({ text: message.text }),
      contentType: 'application/json',
    });
    return result.ok ? succeed(undefined) : fail(result.error);
  },
});
