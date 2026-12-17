import { DEPLOYMENT_MODES } from '@aiu-pms/shared';
import { config } from '../config/env.js';
import { getFirebaseFirestore, initFirebaseAdmin } from '../config/firebase.js';
import { getSqliteDb } from '../database/sqlite.js';
import { runMigrations } from '../database/migrations/runner.js';
import type { IDataStore } from './interfaces.js';
import { SqliteDataStore } from './sqlite/sqliteDataStore.js';
import { FirestoreDataStore } from './firestore/firestoreDataStore.js';

let primaryStore: IDataStore | null = null;
let cloudStore: FirestoreDataStore | null = null;

export function getPrimaryDataStore(): IDataStore {
  if (primaryStore) return primaryStore;

  initFirebaseAdmin();

  if (config.deploymentMode === DEPLOYMENT_MODES.CLOUD) {
    const fsDb = getFirebaseFirestore();
    if (!fsDb) {
      throw new Error('DEPLOYMENT_MODE=cloud requires Firebase Admin Firestore credentials or emulator');
    }
    primaryStore = new FirestoreDataStore(fsDb);
    return primaryStore;
  }

  // Local and Hybrid modes use local SQLite as the operational primary store
  const sqlite = getSqliteDb();
  runMigrations(sqlite);
  primaryStore = new SqliteDataStore(sqlite);
  return primaryStore;
}

export function getCloudDataStore(): FirestoreDataStore | null {
  if (cloudStore) return cloudStore;
  const fsDb = getFirebaseFirestore();
  if (!fsDb) return null;
  cloudStore = new FirestoreDataStore(fsDb);
  return cloudStore;
}

export function setPrimaryDataStoreForTests(store: IDataStore): void {
  primaryStore = store;
}
