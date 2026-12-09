/**
 * Thin `SqlDb` adapter over Node 22 built-in `node:sqlite` (`DatabaseSync`).
 * Automatically creates parent directories for file paths and enables WAL mode,
 * foreign keys, and NORMAL synchronous mode on open.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type SqlParam = string | number | bigint | Uint8Array | null;

export interface SqlRunResult {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}

export interface SqlStatement<TRow = Record<string, unknown>> {
  run(...params: SqlParam[]): SqlRunResult;
  get(...params: SqlParam[]): TRow | undefined;
  all(...params: SqlParam[]): TRow[];
}

export interface SqlDb {
  readonly path: string;
  exec(sql: string): void;
  prepare<TRow = Record<string, unknown>>(sql: string): SqlStatement<TRow>;
  transaction<T>(fn: () => T): T;
  getJournalMode(): string;
  close(): void;
}

export const DEFAULT_SQLITE_PATH = resolve(process.cwd(), 'data', 'table.sqlite');

class NodeSqliteDb implements SqlDb {
  readonly path: string;
  private readonly db: DatabaseSync;
  private txDepth = 0;
  private closed = false;

  constructor(dbPath: string) {
    const isMemoryOrUri = dbPath === ':memory:' || dbPath.startsWith('file:');
    const resolvedPath = isMemoryOrUri ? dbPath : resolve(dbPath);
    this.path = resolvedPath;
    if (!isMemoryOrUri) {
      mkdirSync(dirname(resolvedPath), { recursive: true });
    }
    this.db = new DatabaseSync(resolvedPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  prepare<TRow = Record<string, unknown>>(sql: string): SqlStatement<TRow> {
    const stmt = this.db.prepare(sql);
    return {
      run: (...params: SqlParam[]): SqlRunResult => stmt.run(...params),
      get: (...params: SqlParam[]): TRow | undefined => stmt.get(...params) as TRow | undefined,
      all: (...params: SqlParam[]): TRow[] => stmt.all(...params) as TRow[],
    };
  }

  transaction<T>(fn: () => T): T {
    const depth = this.txDepth;
    const spName = `sp_tx_${depth}`;
    if (depth === 0) {
      this.db.exec('BEGIN IMMEDIATE');
    } else {
      this.db.exec(`SAVEPOINT ${spName}`);
    }
    this.txDepth = depth + 1;
    try {
      const result = fn();
      this.txDepth = depth;
      if (depth === 0) {
        this.db.exec('COMMIT');
      } else {
        this.db.exec(`RELEASE SAVEPOINT ${spName}`);
      }
      return result;
    } catch (err) {
      this.txDepth = depth;
      try {
        if (depth === 0) {
          this.db.exec('ROLLBACK');
        } else {
          this.db.exec(`ROLLBACK TO SAVEPOINT ${spName}`);
          this.db.exec(`RELEASE SAVEPOINT ${spName}`);
        }
      } catch {
        // Best-effort rollback if DB is already in error state
      }
      throw err;
    }
  }

  getJournalMode(): string {
    const row = this.db.prepare('PRAGMA journal_mode').get() as { journal_mode?: string } | undefined;
    return String(row?.journal_mode ?? '').toLowerCase();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}

export function openSqliteDb(dbPath: string = DEFAULT_SQLITE_PATH): SqlDb {
  return new NodeSqliteDb(dbPath);
}
