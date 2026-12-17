import { v4 as uuidv4 } from 'uuid';
import {
  CONFLICT_STATUSES,
  SYNC_STATUSES,
  type AuthUser,
  type SyncConflictRecord,
  type SyncQueueRecord,
  type SyncStatusSummary,
} from '@aiu-pms/shared';
import { config } from '../config/env.js';
import { getFirebaseFirestore } from '../config/firebase.js';
import { logger } from '../config/logger.js';
import { getCloudDataStore, getPrimaryDataStore } from '../repositories/factory.js';
import type { IRepositories } from '../repositories/interfaces.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

export interface IngestOperationResult {
  operationId: string;
  outcome: 'APPLIED' | 'DUPLICATE_SKIPPED' | 'CONFLICT' | 'FAILED';
  cloudVersion?: number;
  cloudPayload?: Record<string, unknown>;
  error?: string;
}

const ENTITY_COLLECTION_MAP: Record<string, string> = {
  universities: 'universities',
  users: 'users',
  participants: 'participants',
  hostels: 'hostels',
  rooms: 'rooms',
  beds: 'beds',
  accommodation_allocations: 'accommodation_allocations',
  stay_records: 'stay_records',
  materials: 'materials',
  material_transactions: 'material_transactions',
  correction_requests: 'correction_requests',
};

export async function processIncomingSyncOperationToFirestore(
  op: {
    operationId: string;
    entityType: string;
    entityId: string;
    operationType: string;
    recordVersion: number;
    baseVersion: number;
    payload: Record<string, unknown>;
    operatorId: string;
  }
): Promise<IngestOperationResult> {
  const firestore = getFirebaseFirestore();
  if (!firestore) {
    return {
      operationId: op.operationId,
      outcome: 'FAILED',
      error: 'Cloud Firestore is not configured on this node',
    };
  }

  const collectionName = ENTITY_COLLECTION_MAP[op.entityType];
  if (!collectionName) {
    return {
      operationId: op.operationId,
      outcome: 'FAILED',
      error: `Unsupported sync entity type: ${op.entityType}`,
    };
  }

  try {
    return await firestore.runTransaction(async (tx) => {
      const processedRef = firestore.collection('processed_operations').doc(op.operationId);
      const processedSnap = await tx.get(processedRef);
      if (processedSnap.exists) {
        return { operationId: op.operationId, outcome: 'DUPLICATE_SKIPPED' };
      }

      const targetRef = firestore.collection(collectionName).doc(op.entityId);
      const targetSnap = await tx.get(targetRef);

      if (targetSnap.exists) {
        const current = targetSnap.data() as Record<string, unknown>;
        const cloudVersion = Number(current.version ?? 1);
        if (op.baseVersion !== cloudVersion && op.operationType !== 'FORCE_LOCAL') {
          return {
            operationId: op.operationId,
            outcome: 'CONFLICT',
            cloudVersion,
            cloudPayload: current,
          };
        }
      }

      tx.set(
        targetRef,
        {
          ...op.payload,
          version: op.recordVersion,
          syncStatus: 'SYNCED',
        },
        { merge: true }
      );
      tx.set(processedRef, {
        operationId: op.operationId,
        entityType: op.entityType,
        entityId: op.entityId,
        operatorId: op.operatorId,
        processedAt: new Date().toISOString(),
      });

      return { operationId: op.operationId, outcome: 'APPLIED' };
    });
  } catch (err) {
    logger.error({ err, operationId: op.operationId }, 'Firestore sync ingest error');
    return {
      operationId: op.operationId,
      outcome: 'FAILED',
      error: err instanceof Error ? err.message : 'Unknown Firestore error',
    };
  }
}

export async function getSyncStatusSummary(): Promise<SyncStatusSummary> {
  const store = getPrimaryDataStore();
  const repos = store.getRepos();
  const [localHealthy, settings, counts, lastSync, recentQueue, openConflicts] = await Promise.all([
    store.isHealthy(),
    repos.settings.getAll(),
    repos.sync.countQueueByStatus(),
    repos.sync.getLastSyncedAt(),
    repos.sync.listQueue(undefined, 50),
    repos.sync.listConflicts(CONFLICT_STATUSES.OPEN),
  ]);

  let firebaseConnected = false;
  const cloud = getCloudDataStore();
  if (cloud) {
    firebaseConnected = await cloud.isHealthy();
  } else if (config.cloudServerUrl) {
    try {
      const resp = await fetch(`${config.cloudServerUrl}/api/health`, {
        signal: AbortSignal.timeout(2500),
      });
      firebaseConnected = resp.ok;
    } catch {
      firebaseConnected = false;
    }
  }

  return {
    deploymentMode: settings.deploymentMode,
    allocationAuthority: settings.allocationAuthority,
    localDbConnected: localHealthy,
    firebaseConnected,
    lastSuccessfulSyncAt: lastSync,
    pendingCount: counts.PENDING,
    syncingCount: counts.SYNCING,
    failedCount: counts.FAILED,
    conflictCount: openConflicts.length,
    syncedCount: counts.SYNCED,
    recentQueue,
    openConflicts,
  };
}

export async function runSyncBatch(options?: { retryFailed?: boolean }): Promise<{
  processed: number;
  synced: number;
  conflicts: number;
  failed: number;
}> {
  const store = getPrimaryDataStore();
  const repos = store.getRepos();

  const pending = await repos.sync.listQueue(SYNC_STATUSES.PENDING, config.syncBatchSize);
  const failedItems = options?.retryFailed
    ? await repos.sync.listQueue(SYNC_STATUSES.FAILED, config.syncBatchSize)
    : [];
  const batch: SyncQueueRecord[] = [...pending, ...failedItems];

  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  const firestore = getFirebaseFirestore();
  const hasRemoteEndpoint = Boolean(config.cloudServerUrl);

  for (const item of batch) {
    await repos.sync.updateQueueStatus(item.operationId, SYNC_STATUSES.SYNCING, null, false);
    const parsedPayload = JSON.parse(item.payload) as Record<string, unknown>;

    let result: IngestOperationResult;
    if (firestore) {
      result = await processIncomingSyncOperationToFirestore({
        operationId: item.operationId,
        entityType: item.entityType,
        entityId: item.entityId,
        operationType: item.operationType,
        recordVersion: item.recordVersion,
        baseVersion: item.baseVersion,
        payload: parsedPayload,
        operatorId: item.operatorId,
      });
    } else if (hasRemoteEndpoint) {
      try {
        const resp = await fetch(`${config.cloudServerUrl}/api/sync/ingest`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-sync-secret': config.syncSharedSecret,
          },
          body: JSON.stringify({
            operationId: item.operationId,
            entityType: item.entityType,
            entityId: item.entityId,
            operationType: item.operationType,
            recordVersion: item.recordVersion,
            baseVersion: item.baseVersion,
            payload: parsedPayload,
            operatorId: item.operatorId,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) {
          result = {
            operationId: item.operationId,
            outcome: 'FAILED',
            error: `Remote sync endpoint returned HTTP ${resp.status}`,
          };
        } else {
          const json = (await resp.json()) as { data: IngestOperationResult };
          result = json.data;
        }
      } catch (err) {
        result = {
          operationId: item.operationId,
          outcome: 'FAILED',
          error: err instanceof Error ? err.message : 'Network error reaching cloud backend',
        };
      }
    } else {
      result = {
        operationId: item.operationId,
        outcome: 'FAILED',
        error: 'Cloud synchronization target is not configured (set Firebase credentials or CLOUD_SERVER_URL)',
      };
    }

    if (result.outcome === 'APPLIED' || result.outcome === 'DUPLICATE_SKIPPED') {
      await repos.sync.updateQueueStatus(item.operationId, SYNC_STATUSES.SYNCED, null, false);
      if (item.entityType === 'participants') {
        const p = await repos.participants.findById(item.entityId);
        if (p) {
          await repos.participants.update(p.id, { syncStatus: SYNC_STATUSES.SYNCED });
        }
      }
      synced++;
    } else if (result.outcome === 'CONFLICT') {
      await repos.sync.updateQueueStatus(
        item.operationId,
        SYNC_STATUSES.CONFLICT,
        `Version conflict: local base v${item.baseVersion}, cloud v${result.cloudVersion}`,
        false
      );
      await repos.sync.createConflict({
        id: uuidv4(),
        operationId: item.operationId,
        entityType: item.entityType,
        entityId: item.entityId,
        localVersion: item.recordVersion,
        cloudVersion: result.cloudVersion ?? 1,
        localPayload: item.payload,
        cloudPayload: JSON.stringify(result.cloudPayload ?? {}),
        status: CONFLICT_STATUSES.OPEN,
        resolvedBy: null,
        resolvedAt: null,
        resolutionNotes: null,
        createdAt: new Date().toISOString(),
      });
      if (item.entityType === 'participants') {
        const p = await repos.participants.findById(item.entityId);
        if (p) {
          await repos.participants.update(p.id, { syncStatus: SYNC_STATUSES.CONFLICT });
        }
      }
      conflicts++;
    } else {
      await repos.sync.updateQueueStatus(
        item.operationId,
        SYNC_STATUSES.FAILED,
        result.error ?? 'Synchronization failed',
        true
      );
      failed++;
    }
  }

  return { processed: batch.length, synced, conflicts, failed };
}

/**
 * Controlled Cloud-to-Local synchronization pull:
 * Fetches cloud records and applies non-conflicting newer versions to local SQLite.
 * If local SQLite has unsynced mutations for the same entity, creates a conflict instead of overwriting.
 */
export async function pullCloudUpdatesToLocal(): Promise<{
  pulled: number;
  conflicts: number;
}> {
  const firestore = getFirebaseFirestore();
  if (!firestore) return { pulled: 0, conflicts: 0 };

  const store = getPrimaryDataStore();
  if (store.adapterName !== 'sqlite') return { pulled: 0, conflicts: 0 };

  const repos = store.getRepos();
  const pendingItems = await repos.sync.listQueue(SYNC_STATUSES.PENDING, 500);
  const failedItems = await repos.sync.listQueue(SYNC_STATUSES.FAILED, 500);
  const dirtyEntities = new Set(
    [...pendingItems, ...failedItems].map((q) => `${q.entityType}:${q.entityId}`)
  );

  let pulled = 0;
  let conflicts = 0;

  const snap = await firestore.collection('participants').get();
  for (const doc of snap.docs) {
    const cloudP = doc.data() as Record<string, unknown>;
    const id = String(cloudP.id ?? doc.id);
    const cloudVersion = Number(cloudP.version ?? 1);
    const localP = await repos.participants.findById(id);

    if (dirtyEntities.has(`participants:${id}`) && localP && cloudVersion > localP.version) {
      await repos.sync.createConflict({
        id: uuidv4(),
        operationId: `pull-${id}-${cloudVersion}`,
        entityType: 'participants',
        entityId: id,
        localVersion: localP.version,
        cloudVersion,
        localPayload: JSON.stringify(localP),
        cloudPayload: JSON.stringify(cloudP),
        status: CONFLICT_STATUSES.OPEN,
        resolvedBy: null,
        resolvedAt: null,
        resolutionNotes: null,
        createdAt: new Date().toISOString(),
      });
      conflicts++;
      continue;
    }

    if (localP && cloudVersion > localP.version && !dirtyEntities.has(`participants:${id}`)) {
      await repos.participants.update(id, {
        fullName: String(cloudP.fullName ?? localP.fullName),
        contactNumber: String(cloudP.contactNumber ?? localP.contactNumber),
        emergencyContactNumber: String(
          cloudP.emergencyContactNumber ?? localP.emergencyContactNumber
        ),
        remarks: (cloudP.remarks as string | null | undefined) ?? localP.remarks,
        verificationStatus:
          (cloudP.verificationStatus as typeof localP.verificationStatus | undefined) ??
          localP.verificationStatus,
        syncStatus: SYNC_STATUSES.SYNCED,
      });
      pulled++;
    }
  }

  return { pulled, conflicts };
}

export async function resolveSyncConflictTx(
  repos: IRepositories,
  conflictId: string,
  input: {
    resolution: 'RESOLVED_LOCAL' | 'RESOLVED_CLOUD' | 'RESOLVED_MERGED';
    mergedPayload?: Record<string, unknown>;
    resolutionNotes: string;
  },
  actor: AuthUser
): Promise<SyncConflictRecord> {
  const conflict = await repos.sync.findConflictById(conflictId);
  if (!conflict) throw new NotFoundError('Sync conflict not found');
  if (conflict.status !== CONFLICT_STATUSES.OPEN) {
    throw new ConflictError('Conflict has already been resolved');
  }

  const now = new Date().toISOString();
  const localObj = JSON.parse(conflict.localPayload) as Record<string, unknown>;
  const cloudObj = JSON.parse(conflict.cloudPayload) as Record<string, unknown>;
  const chosenPayload =
    input.resolution === 'RESOLVED_CLOUD'
      ? cloudObj
      : input.resolution === 'RESOLVED_MERGED'
        ? { ...cloudObj, ...localObj, ...(input.mergedPayload ?? {}) }
        : localObj;

  const nextVersion = Math.max(conflict.localVersion, conflict.cloudVersion) + 1;

  // Apply chosen resolution to local entity when entity is participant
  if (conflict.entityType === 'participants') {
    const existing = await repos.participants.findById(conflict.entityId);
    if (existing) {
      await repos.participants.update(existing.id, {
        fullName: (chosenPayload.fullName as string | undefined) ?? existing.fullName,
        contactNumber:
          (chosenPayload.contactNumber as string | undefined) ?? existing.contactNumber,
        emergencyContactNumber:
          (chosenPayload.emergencyContactNumber as string | undefined) ??
          existing.emergencyContactNumber,
        remarks: (chosenPayload.remarks as string | null | undefined) ?? existing.remarks,
        syncStatus: SYNC_STATUSES.PENDING,
        lastModifiedBy: actor.id,
        updatedAt: now,
      });
    }
  }

  const resolved = await repos.sync.resolveConflict(conflictId, {
    status: input.resolution,
    resolvedBy: actor.id,
    resolvedAt: now,
    resolutionNotes: input.resolutionNotes,
  });

  await repos.sync.updateQueueStatus(conflict.operationId, SYNC_STATUSES.SYNCED, null, false);

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: null,
    action: 'SYNC_CONFLICT_RESOLVED',
    entityType: conflict.entityType,
    entityId: conflict.entityId,
    previousValue: { local: localObj, cloud: cloudObj },
    updatedValue: { resolution: input.resolution, payload: chosenPayload, nextVersion },
    reason: input.resolutionNotes,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: conflict.entityType,
    entityId: conflict.entityId,
    operationType: 'FORCE_LOCAL',
    recordVersion: nextVersion,
    baseVersion: conflict.cloudVersion,
    payload: { ...chosenPayload, version: nextVersion },
    operatorId: actor.id,
  });

  return resolved;
}

let syncTimer: NodeJS.Timeout | null = null;

export function startBackgroundSyncWorker(): void {
  if (config.deploymentMode !== 'hybrid' || syncTimer) return;
  const intervalMs = Math.max(10, config.syncIntervalSeconds) * 1000;
  syncTimer = setInterval(() => {
    runSyncBatch({ retryFailed: false }).catch((err) => {
      logger.warn({ err }, 'Background sync batch encountered an error');
    });
  }, intervalMs);
  syncTimer.unref();
  logger.info({ intervalSeconds: config.syncIntervalSeconds }, 'Background sync worker started');
}

export function stopBackgroundSyncWorker(): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}
