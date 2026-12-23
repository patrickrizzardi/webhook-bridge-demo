import { fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import type { BridgeDatabase } from '../../database/database.ts';

export type ReplayFailure = 'not_found' | 'not_dead';

export const replayDeadEvent = async (
  database: BridgeDatabase,
  eventId: number,
  nowMs: number,
): Promise<Result<{ readonly replayedSinks: number }, ReplayFailure>> =>
  database.transaction().execute(async (transaction) => {
    const event = await transaction
      .selectFrom('events')
      .select('id')
      .where('id', '=', eventId)
      .executeTakeFirst();
    if (event === undefined) {
      return fail('not_found');
    }
    const revived = await transaction
      .updateTable('deliveries')
      .set({
        status: 'pending',
        attempts: 0,
        next_attempt_at: nowMs,
        updated_at: new Date(nowMs).toISOString(),
      })
      .where('event_id', '=', eventId)
      .where('status', '=', 'dead')
      .returning('id')
      .execute();
    return revived.length === 0 ? fail('not_dead') : succeed({ replayedSinks: revived.length });
  });
