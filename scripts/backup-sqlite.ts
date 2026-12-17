import fs from 'node:fs';
import path from 'node:path';
import { getSqliteDb, closeSqliteDb } from '../backend/src/database/sqlite.js';

async function main(): Promise<void> {
  const backupDir = path.resolve(process.cwd(), 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(backupDir, `aiu-pms-${timestamp}.db`);
  const db = getSqliteDb();
  await db.backup(dest);
  closeSqliteDb();
  console.log(`SQLite backup saved to: ${dest}`);
}

main().catch((err) => {
  console.error('Backup failed:', err);
  process.exit(1);
});
