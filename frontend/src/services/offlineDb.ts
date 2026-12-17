import Dexie, { type Table } from 'dexie';

export interface PendingOfflineOperation {
  id?: number;
  clientOperationId: string;
  operationType: 'REGISTER_PARTICIPANT' | 'CHECK_IN' | 'CHECK_OUT' | 'MATERIAL_TX';
  endpoint: string;
  method: 'POST';
  payload: Record<string, unknown>;
  displaySummary: string;
  status: 'PENDING_OFFLINE' | 'FAILED_OFFLINE';
  errorMessage?: string;
  createdAt: string;
}

export interface OfflineReferenceCache {
  key: string;
  data: unknown;
  cachedAt: string;
}

class AiuPmsOfflineDb extends Dexie {
  pendingOperations!: Table<PendingOfflineOperation, number>;
  referenceCache!: Table<OfflineReferenceCache, string>;

  constructor() {
    super('aiu_pms_offline_db');
    this.version(1).stores({
      pendingOperations: '++id, clientOperationId, operationType, status, createdAt',
      referenceCache: 'key, cachedAt',
    });
  }
}

export const offlineDb = new AiuPmsOfflineDb();

export async function queueOfflineOperation(
  op: Omit<PendingOfflineOperation, 'id' | 'status' | 'createdAt'>
): Promise<void> {
  await offlineDb.pendingOperations.add({
    ...op,
    status: 'PENDING_OFFLINE',
    createdAt: new Date().toISOString(),
  });
}

export async function cacheReferenceData(key: string, data: unknown): Promise<void> {
  await offlineDb.referenceCache.put({
    key,
    data,
    cachedAt: new Date().toISOString(),
  });
}

export async function getCachedReferenceData<T>(key: string): Promise<T | null> {
  const row = await offlineDb.referenceCache.get(key);
  return row ? (row.data as T) : null;
}
