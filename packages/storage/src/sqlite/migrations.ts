/**
 * Versioned SQLite migration runner backed by `schema_migrations`.
 */
import type { SqlDb } from './db';
import { SQLITE_MIGRATION_V1_SQL } from './schema';

export interface SqliteMigration {
  version: number;
  name: string;
  sql: string;
}

export const SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  {
    version: 1,
    name: '001_initial_v2_table_schema',
    sql: SQLITE_MIGRATION_V1_SQL,
  },
];

/**
 * Ensures `schema_migrations` exists and applies all pending migrations transactionally.
 * Returns the list of newly applied migration version numbers.
 */
export function runSqliteMigrations(db: SqlDb): number[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = db
    .prepare<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version ASC')
    .all();
  const applied = new Set<number>(appliedRows.map((r) => Number(r.version)));
  const newlyApplied: number[] = [];

  for (const mig of SQLITE_MIGRATIONS) {
    if (applied.has(mig.version)) continue;
    db.transaction(() => {
      db.exec(mig.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        mig.version,
        mig.name,
        Date.now(),
      );
    });
    newlyApplied.push(mig.version);
  }

  return newlyApplied;
}
