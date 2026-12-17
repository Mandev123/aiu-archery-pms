import type Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import {
  ARCHERY_CATEGORIES,
  DEFAULT_MATERIAL_TYPES,
  type ArcheryCategoryCode,
} from '@aiu-pms/shared';
import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { initialSchemaMigration, type Migration } from './001_initial.js';

const MIGRATIONS: Migration[] = [
  initialSchemaMigration,
  {
    id: '002',
    name: '002_expand_hostel_types',
    sql: `
      PRAGMA foreign_keys = OFF;
      CREATE TABLE IF NOT EXISTS hostels_new (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        hostel_type TEXT NOT NULL CHECK (hostel_type IN ('MALE', 'FEMALE', 'COED', 'OFFICIALS', 'INTERNATIONAL', 'OTHER')),
        total_rooms INTEGER NOT NULL DEFAULT 0,
        total_capacity INTEGER NOT NULL DEFAULT 0,
        supervisor_name TEXT NOT NULL,
        supervisor_contact TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        remarks TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      INSERT OR IGNORE INTO hostels_new SELECT * FROM hostels;
      DROP TABLE hostels;
      ALTER TABLE hostels_new RENAME TO hostels;
      PRAGMA foreign_keys = ON;
    `,
  },
];

const CATEGORY_LABELS: Record<ArcheryCategoryCode, string> = {
  INDIAN: 'Indian Round',
  RECURVE: 'Recurve Division',
  COMPOUND: 'Compound Division',
};

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedStmt = db.prepare('SELECT id FROM schema_migrations WHERE id = ?');
  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const migration of MIGRATIONS) {
    const existing = appliedStmt.get(migration.id);
    if (!existing) {
      db.transaction(() => {
        db.exec(migration.sql);
        insertMigration.run(migration.id, migration.name, new Date().toISOString());
      })();
      logger.info({ migration: migration.name }, 'Applied SQLite migration');
    }
  }

  ensureReferenceData(db);
}

export function ensureReferenceData(db: Database.Database): void {
  const now = new Date().toISOString();

  db.transaction(() => {
    const insertCat = db.prepare(`
      INSERT OR IGNORE INTO sports_categories (id, code, name, is_active, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, ?)
    `);
    for (const code of Object.values(ARCHERY_CATEGORIES)) {
      insertCat.run(uuidv4(), code, CATEGORY_LABELS[code], now, now);
    }

    const insertMat = db.prepare(`
      INSERT OR IGNORE INTO materials (
        id, name, total_stock, available_stock, issued_quantity, returned_quantity,
        damaged_quantity, missing_quantity, is_active, version, created_at, updated_at
      ) VALUES (?, ?, 0, 0, 0, 0, 0, 0, 1, 1, ?, ?)
    `);
    for (const name of DEFAULT_MATERIAL_TYPES) {
      insertMat.run(uuidv4(), name, now, now);
    }

    const defaultSettings: Array<[string, string]> = [
      ['deploymentMode', config.deploymentMode],
      ['allocationAuthority', config.allocationAuthority],
      ['releaseBedOnCheckout', 'true'],
      ['allowSupervisorExport', 'true'],
      ['allowOfflineAllocationPending', 'true'],
      ['championshipName', 'All India Inter-University Archery Championship'],
      ['hostInstitution', 'Tezpur University'],
      ['dataRetentionDays', '365'],
    ];

    const insertSetting = db.prepare(`
      INSERT OR IGNORE INTO app_settings (key, value, updated_by, updated_at)
      VALUES (?, ?, 'system', ?)
    `);
    for (const [k, v] of defaultSettings) {
      insertSetting.run(k, v, now);
    }
  })();
}
