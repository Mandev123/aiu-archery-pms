import { describe, expect, it, vi } from 'vitest';
import * as fbConfig from '../../backend/src/config/firebase.js';
import { processIncomingSyncOperationToFirestore } from '../../backend/src/sync/syncEngine.js';

describe('Cloud Synchronization Idempotency & Conflict Detection', () => {
  it('skips duplicate operationId retries without overwriting cloud records', async () => {
    const setSpy = vi.fn();
    const fakeFirestore = {
      collection: (name: string) => ({
        doc: (id: string) => ({ path: `${name}/${id}` }),
      }),
      runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: async (ref: { path: string }) => {
            if (ref.path.startsWith('processed_operations/')) {
              return { exists: true, data: () => ({ operationId: 'op-dup-1' }) };
            }
            return { exists: false };
          },
          set: setSpy,
        };
        return fn(tx);
      },
    };

    vi.spyOn(fbConfig, 'getFirebaseFirestore').mockReturnValue(
      fakeFirestore as unknown as ReturnType<typeof fbConfig.getFirebaseFirestore>
    );

    const res = await processIncomingSyncOperationToFirestore({
      operationId: 'op-dup-1',
      entityType: 'participants',
      entityId: 'p-1',
      operationType: 'CREATE',
      recordVersion: 1,
      baseVersion: 0,
      payload: { fullName: 'Duplicate Retry' },
      operatorId: 'u-1',
    });

    expect(res.outcome).toBe('DUPLICATE_SKIPPED');
    expect(setSpy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('detects version conflicts instead of blindly overwriting cloud data', async () => {
    const setSpy = vi.fn();
    const fakeFirestore = {
      collection: (name: string) => ({
        doc: (id: string) => ({ path: `${name}/${id}` }),
      }),
      runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: async (ref: { path: string }) => {
            if (ref.path.startsWith('processed_operations/')) {
              return { exists: false };
            }
            return {
              exists: true,
              data: () => ({ id: 'p-1', version: 4, fullName: 'Cloud v4 Name' }),
            };
          },
          set: setSpy,
        };
        return fn(tx);
      },
    };

    vi.spyOn(fbConfig, 'getFirebaseFirestore').mockReturnValue(
      fakeFirestore as unknown as ReturnType<typeof fbConfig.getFirebaseFirestore>
    );

    const res = await processIncomingSyncOperationToFirestore({
      operationId: 'op-conflict-1',
      entityType: 'participants',
      entityId: 'p-1',
      operationType: 'UPDATE',
      recordVersion: 3,
      baseVersion: 2, // mismatch vs cloud v4
      payload: { fullName: 'Local v3 Name' },
      operatorId: 'u-1',
    });

    expect(res.outcome).toBe('CONFLICT');
    expect(res.cloudVersion).toBe(4);
    expect(res.cloudPayload).toMatchObject({ fullName: 'Cloud v4 Name' });
    expect(setSpy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
