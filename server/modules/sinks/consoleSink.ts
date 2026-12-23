import { attempt } from '@shared/utils/result.ts';

import type { Sink } from './sink.ts';

export const createConsoleSink = (): Sink => ({
  name: 'console',
  send: async (message) =>
    attempt(async () => {
      console.log(`[${message.provider}] ${message.text}`);
      return Promise.resolve();
    }),
});
