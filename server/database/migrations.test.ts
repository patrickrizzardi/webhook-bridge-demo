import { expect, test } from 'bun:test';
import { sql } from 'kysely';

import { createMigrator, openDatabase } from './database.ts';

const tableNames = async (
  database: Awaited<ReturnType<typeof openDatabase>>,
): Promise<Array<string>> => {
  const { rows } = await sql<{
    name: string;
  }>`select name from sqlite_master where type = 'table' and name in ('events', 'deliveries')`.execute(
    database,
  );
  return rows.map((row) => row.name).sort();
};

test('High: the schema migration loses rows on a rerun or cannot be rolled back', async () => {
  const database = await openDatabase(':memory:');
  await database
    .insertInto('events')
    .values({
      provider: 'stripe',
      provider_event_id: 'evt_1',
      event_type: 'checkout.session.completed',
      message_json: null,
      received_at: '2026-12-23T00:00:00.000Z',
    })
    .execute();
  expect(await tableNames(database)).toEqual(['deliveries', 'events']);

  const migrator = createMigrator(database);
  const rerun = await migrator.migrateToLatest();
  expect(rerun.error).toBeUndefined();
  expect(await database.selectFrom('events').select('id').execute()).toHaveLength(1);

  const rollback = await migrator.migrateDown();
  expect(rollback.error).toBeUndefined();
  expect(await tableNames(database)).toEqual([]);
});
