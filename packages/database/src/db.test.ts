import { afterEach, describe, expect, it } from 'vitest';
import { checkDatabase, openDatabase, runMigrations, type DatabaseHandle } from './db.js';

let handle: DatabaseHandle | undefined;

afterEach(() => {
  handle?.close();
  handle = undefined;
});

describe('database', () => {
  it('runs the initial migration and answers a health query', () => {
    handle = openDatabase(':memory:');
    runMigrations(handle);
    checkDatabase(handle);

    const rows = handle.sqlite
      .prepare("select name from sqlite_master where type = 'table' and name = 'tracks'")
      .all();

    expect(rows).toHaveLength(1);
  });
});
