import { getSqliteDb, closeSqliteDb } from '../backend/src/database/sqlite.js';
import { runMigrations } from '../backend/src/database/migrations/runner.js';

const db = getSqliteDb();
runMigrations(db);
console.log('SQLite migrations completed successfully.');
closeSqliteDb();
