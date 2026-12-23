import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import type { Sink } from '../sinks/index.ts';

export const createSimulatedSheetsSink = (failuresByEventId: ReadonlyMap<string, number>): Sink => {
  const failuresSoFar = new Map<string, number>();
  return {
    name: 'sheets-simulated',
    send: async (message): Promise<Result<void, string>> => {
      const failuresPlanned = failuresByEventId.get(message.providerEventId) ?? 0;
      const failuresDone = failuresSoFar.get(message.providerEventId) ?? 0;
      if (failuresDone < failuresPlanned) {
        failuresSoFar.set(message.providerEventId, failuresDone + 1);
        return Promise.resolve(fail('simulated Google Sheets outage (HTTP 503)'));
      }
      return Promise.resolve(succeed(undefined));
    },
  };
};
