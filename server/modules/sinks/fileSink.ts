import { appendFile } from 'node:fs/promises';

import { attempt } from '@shared/utils/result.ts';

import type { Sink } from './sink.ts';

export const createFileSink = (outboxPath: string): Sink => ({
  name: 'file',
  send: async (message) =>
    attempt(async () => {
      await appendFile(outboxPath, `${JSON.stringify(message)}\n`);
    }),
});
