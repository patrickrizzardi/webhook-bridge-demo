import type { Kysely } from 'kysely';
import { sql } from 'kysely';

export const up = async (database: Kysely<unknown>): Promise<void> => {
  await database.schema
    .createTable('events')
    .addColumn('id', 'integer', (column) => column.primaryKey().autoIncrement())
    .addColumn('provider', 'text', (column) => column.notNull())
    .addColumn('provider_event_id', 'text', (column) => column.notNull())
    .addColumn('event_type', 'text', (column) => column.notNull())
    .addColumn('message_json', 'text')
    .addColumn('received_at', 'text', (column) => column.notNull())
    .addUniqueConstraint('events_provider_event_id_unique', ['provider', 'provider_event_id'])
    .execute();

  await database.schema
    .createTable('deliveries')
    .addColumn('id', 'integer', (column) => column.primaryKey().autoIncrement())
    .addColumn('event_id', 'integer', (column) =>
      column.notNull().references('events.id').onDelete('cascade'),
    )
    .addColumn('sink', 'text', (column) => column.notNull())
    .addColumn('status', 'text', (column) =>
      column.notNull().check(sql`status in ('pending', 'delivered', 'dead')`),
    )
    .addColumn('attempts', 'integer', (column) => column.notNull().defaultTo(0))
    .addColumn('next_attempt_at', 'integer', (column) => column.notNull())
    .addColumn('last_error', 'text')
    .addColumn('updated_at', 'text', (column) => column.notNull())
    .addUniqueConstraint('deliveries_event_sink_unique', ['event_id', 'sink'])
    .execute();

  await database.schema
    .createIndex('deliveries_due_index')
    .on('deliveries')
    .columns(['status', 'next_attempt_at'])
    .execute();
};

export const down = async (database: Kysely<unknown>): Promise<void> => {
  await database.schema.dropTable('deliveries').execute();
  await database.schema.dropTable('events').execute();
};
