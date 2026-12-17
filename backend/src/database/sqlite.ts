import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/env.js';
import { logger } from '../config/logger.js';

let dbInstance: Database.Database | null = null;

export function openSqliteDatabase(dbPath = config.sqliteDbPath): Database.Database {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');
  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
  }
  db.pragma('busy_timeout = 5000');
  return db;
}

export function getSqliteDb(): Database.Database {
  if (!dbInstance) {
    dbInstance = openSqliteDatabase(config.sqliteDbPath);
    logger.info({ dbPath: config.sqliteDbPath }, 'SQLite database opened');
  }
  return dbInstance;
}

export function setSqliteDb(db: Database.Database): void {
  dbInstance = db;
}

export function closeSqliteDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
