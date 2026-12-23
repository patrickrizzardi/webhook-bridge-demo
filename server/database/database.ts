import { Database as BunSqlite } from 'bun:sqlite';
import { Kysely } from 'kysely';
import { Migrator } from 'kysely/migration';
import { BunSqliteDialect } from 'kysely-bun-sqlite';

import { migrations } from './migrations/index.ts';
import type { Database } from './models/schema.ts';

const BUSY_TIMEOUT_MS = 5000;

export type BridgeDatabase = Kysely<Database>;

export const createMigrator = (database: BridgeDatabase): Migrator =>
  new Migrator({
    db: database,
    provider: {
      getMigrations: async (): Promise<typeof migrations> => Promise.resolve(migrations),
    },
    allowUnorderedMigrations: true,
  });

const migrateToLatest = async (database: BridgeDatabase): Promise<void> => {
  const { error } = await createMigrator(database).migrateToLatest();
  if (error !== undefined) {
    throw error;
  }
};

export const openDatabase = async (filePath: string): Promise<BridgeDatabase> => {
  const sqlite = new BunSqlite(filePath);
  sqlite.run('PRAGMA journal_mode = WAL');
  sqlite.run('PRAGMA foreign_keys = ON');
  sqlite.run(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  const database = new Kysely<Database>({ dialect: new BunSqliteDialect({ database: sqlite }) });
  await migrateToLatest(database);
  return database;
};
