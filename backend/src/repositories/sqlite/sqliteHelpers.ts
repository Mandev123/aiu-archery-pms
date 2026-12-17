import type Database from 'better-sqlite3';
import {
  MATERIAL_STATUSES,
  MATERIAL_TRANSACTION_TYPES,
  type MaterialStatus,
  type ParticipantMaterialBalance,
  type ParticipantMaterialSummary,
} from '@aiu-pms/shared';

export function boolFromDb(val: unknown): boolean {
  return val === 1 || val === true;
}

export function boolToDb(val: boolean): number {
  return val ? 1 : 0;
}

export function computeMaterialSummaryFromRows(
  rows: Array<{
    material_id: string;
    material_name: string;
    transaction_type: string;
    quantity: number;
    transaction_at: string;
  }>
): ParticipantMaterialSummary {
  const byMat = new Map<string, ParticipantMaterialBalance>();

  for (const r of rows) {
    let entry = byMat.get(r.material_id);
    if (!entry) {
      entry = {
        materialId: r.material_id,
        materialName: r.material_name,
        issued: 0,
        returned: 0,
        damaged: 0,
        missing: 0,
        outstanding: 0,
        status: MATERIAL_STATUSES.NOT_ISSUED,
        lastIssuedAt: null,
        lastReturnedAt: null,
      };
      byMat.set(r.material_id, entry);
    }

    if (r.transaction_type === MATERIAL_TRANSACTION_TYPES.ISSUE) {
      entry.issued += r.quantity;
      if (!entry.lastIssuedAt || r.transaction_at > entry.lastIssuedAt) {
        entry.lastIssuedAt = r.transaction_at;
      }
    } else if (r.transaction_type === MATERIAL_TRANSACTION_TYPES.RETURN) {
      entry.returned += r.quantity;
      if (!entry.lastReturnedAt || r.transaction_at > entry.lastReturnedAt) {
        entry.lastReturnedAt = r.transaction_at;
      }
    } else if (r.transaction_type === MATERIAL_TRANSACTION_TYPES.DAMAGE) {
      entry.damaged += r.quantity;
    } else if (r.transaction_type === MATERIAL_TRANSACTION_TYPES.MISSING) {
      entry.missing += r.quantity;
    }
  }

  let totalIssued = 0;
  let totalReturned = 0;
  let totalPending = 0;
  let totalDamagedOrMissing = 0;

  const items: ParticipantMaterialBalance[] = [];
  for (const entry of byMat.values()) {
    const settled = entry.returned + entry.damaged + entry.missing;
    entry.outstanding = Math.max(0, entry.issued - settled);

    let status: MaterialStatus;
    if (entry.issued === 0) {
      status = MATERIAL_STATUSES.NOT_ISSUED;
    } else if (entry.missing > 0 && entry.outstanding === 0 && entry.returned === 0) {
      status = MATERIAL_STATUSES.MISSING;
    } else if (entry.damaged > 0 && entry.outstanding === 0 && entry.returned === 0) {
      status = MATERIAL_STATUSES.DAMAGED;
    } else if (entry.outstanding === 0) {
      status = MATERIAL_STATUSES.RETURNED;
    } else if (entry.returned > 0 || entry.damaged > 0 || entry.missing > 0) {
      status = MATERIAL_STATUSES.PARTIALLY_RETURNED;
    } else {
      status = MATERIAL_STATUSES.ISSUED;
    }
    entry.status = status;

    totalIssued += entry.issued;
    totalReturned += entry.returned;
    totalPending += entry.outstanding;
    totalDamagedOrMissing += entry.damaged + entry.missing;
    items.push(entry);
  }

  let overallStatus: MaterialStatus;
  if (totalIssued === 0) {
    overallStatus = MATERIAL_STATUSES.NOT_ISSUED;
  } else if (totalPending === 0 && totalDamagedOrMissing > 0 && totalReturned === 0) {
    overallStatus = items.some((i) => i.missing > 0)
      ? MATERIAL_STATUSES.MISSING
      : MATERIAL_STATUSES.DAMAGED;
  } else if (totalPending === 0) {
    overallStatus = MATERIAL_STATUSES.RETURNED;
  } else if (totalReturned > 0 || totalDamagedOrMissing > 0) {
    overallStatus = MATERIAL_STATUSES.PARTIALLY_RETURNED;
  } else {
    overallStatus = MATERIAL_STATUSES.ISSUED;
  }

  return {
    overallStatus,
    totalIssued,
    totalReturned,
    totalPending,
    totalDamagedOrMissing,
    items,
  };
}

export class SqliteWriteMutex {
  private queue: Promise<void> = Promise.resolve();

  run<T>(db: Database.Database, fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(async () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn();
        db.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw err;
      }
    });
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}
