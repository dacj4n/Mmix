import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from './schema.js';

export type MmixSchema = typeof schema;
export type MmixDatabase = BetterSQLite3Database<MmixSchema>;

export type DatabaseHandle = {
  db: MmixDatabase;
  sqlite: Database.Database;
  close: () => void;
};

export function openDatabase(databasePath: string): DatabaseHandle {
  if (databasePath !== ':memory:') {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  const sqlite = new Database(databasePath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  return {
    db: drizzle(sqlite, { schema }),
    sqlite,
    close: () => sqlite.close(),
  };
}

export function runMigrations(handle: DatabaseHandle): void {
  // 打包成单文件后 import.meta.url 不再指向 packages/database/dist，
  // 因此允许部署方用 MMIX_MIGRATIONS_DIR 显式指定迁移目录。
  const migrationsFolder = process.env.MMIX_MIGRATIONS_DIR
    ? resolve(process.env.MMIX_MIGRATIONS_DIR)
    : fileURLToPath(new URL('../migrations', import.meta.url));
  migrate(handle.db, { migrationsFolder });
}

export function checkDatabase(handle: DatabaseHandle): void {
  handle.sqlite.prepare('select 1').get();
}
