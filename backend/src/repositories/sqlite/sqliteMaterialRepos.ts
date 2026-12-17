import type Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import {
  ALLOCATION_AUTHORITIES,
  DEPLOYMENT_MODES,
  SYNC_STATUSES,
  type AllocationAuthority,
  type AuditLogRecord,
  type CorrectionRequestRecord,
  type DeploymentMode,
  type MaterialRecord,
  type MaterialTransactionRecord,
  type PaginatedResponse,
  type ParticipantMaterialSummary,
  type SyncConflictRecord,
  type SyncStatus,
} from '@aiu-pms/shared';
import type {
  AuditEntryInput,
  AuditFilterQuery,
  IRepositories,
  MaterialTxFilterQuery,
  OutboxEntryInput,
} from '../interfaces.js';
import { NotFoundError } from '../../utils/errors.js';
import { boolFromDb, boolToDb, computeMaterialSummaryFromRows } from './sqliteHelpers.js';

function mapMaterialRow(r: Record<string, unknown>): MaterialRecord {
  return {
    id: String(r.id),
    name: String(r.name),
    totalStock: Number(r.total_stock),
    availableStock: Number(r.available_stock),
    issuedQuantity: Number(r.issued_quantity),
    returnedQuantity: Number(r.returned_quantity),
    damagedQuantity: Number(r.damaged_quantity),
    missingQuantity: Number(r.missing_quantity),
    isActive: boolFromDb(r.is_active),
    version: Number(r.version),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapMaterialTxRow(r: Record<string, unknown>): MaterialTransactionRecord {
  return {
    id: String(r.id),
    participantId: r.participant_id ? String(r.participant_id) : null,
    participantCode: r.participant_code ? String(r.participant_code) : null,
    participantName: r.participant_name ? String(r.participant_name) : null,
    universityName: r.university_name ? String(r.university_name) : null,
    materialId: String(r.material_id),
    materialName: r.material_name ? String(r.material_name) : undefined,
    transactionType: r.transaction_type as MaterialTransactionRecord['transactionType'],
    quantity: Number(r.quantity),
    condition: r.condition as MaterialTransactionRecord['condition'],
    transactionAt: String(r.transaction_at),
    recordedAt: String(r.recorded_at),
    performedBy: String(r.performed_by),
    performedByName: r.performed_by_name ? String(r.performed_by_name) : undefined,
    remarks: r.remarks ? String(r.remarks) : null,
    version: Number(r.version),
    createdAt: String(r.created_at),
  };
}

function mapCorrectionRow(r: Record<string, unknown>): CorrectionRequestRecord {
  return {
    id: String(r.id),
    participantId: String(r.participant_id),
    participantCode: r.participant_code ? String(r.participant_code) : undefined,
    participantName: r.participant_name ? String(r.participant_name) : undefined,
    universityId: String(r.university_id),
    universityName: r.university_name ? String(r.university_name) : undefined,
    fieldName: String(r.field_name),
    existingValue: String(r.existing_value),
    requestedValue: String(r.requested_value),
    reason: String(r.reason),
    requestedBy: String(r.requested_by),
    requestedByName: r.requested_by_name ? String(r.requested_by_name) : undefined,
    requestedAt: String(r.requested_at),
    status: r.status as CorrectionRequestRecord['status'],
    reviewedBy: r.reviewed_by ? String(r.reviewed_by) : null,
    reviewedByName: r.reviewed_by_name ? String(r.reviewed_by_name) : null,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
    adminRemarks: r.admin_remarks ? String(r.admin_remarks) : null,
    version: Number(r.version),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function createSqliteMaterialAndOpsRepos(
  db: Database.Database
): Pick<
  IRepositories,
  'materials' | 'materialTransactions' | 'corrections' | 'auditLogs' | 'sync' | 'settings'
> {
  const materials: IRepositories['materials'] = {
    async list(includeInactive = false) {
      const where = includeInactive ? '1=1' : 'is_active = 1';
      const rows = db
        .prepare(`SELECT * FROM materials WHERE ${where} ORDER BY name ASC`)
        .all() as Record<string, unknown>[];
      return rows.map(mapMaterialRow);
    },
    async findById(id) {
      const row = db
        .prepare('SELECT * FROM materials WHERE id = ?')
        .get(id) as Record<string, unknown> | undefined;
      return row ? mapMaterialRow(row) : null;
    },
    async findByName(name) {
      const row = db
        .prepare('SELECT * FROM materials WHERE lower(name) = lower(?)')
        .get(name) as Record<string, unknown> | undefined;
      return row ? mapMaterialRow(row) : null;
    },
    async create(material) {
      db.prepare(
        `INSERT INTO materials (
          id, name, total_stock, available_stock, issued_quantity, returned_quantity,
          damaged_quantity, missing_quantity, is_active, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        material.id,
        material.name,
        material.totalStock,
        material.availableStock,
        material.issuedQuantity,
        material.returnedQuantity,
        material.damagedQuantity,
        material.missingQuantity,
        boolToDb(material.isActive),
        material.version,
        material.createdAt,
        material.updatedAt
      );
      const created = await materials.findById(material.id);
      if (!created) throw new Error('Failed to load created material');
      return created;
    },
    async update(id, patch) {
      const existing = await materials.findById(id);
      if (!existing) throw new NotFoundError('Material not found');
      const next = {
        ...existing,
        ...patch,
        version: existing.version + 1,
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
      };
      db.prepare(
        `UPDATE materials SET
          name = ?, total_stock = ?, available_stock = ?, issued_quantity = ?,
          returned_quantity = ?, damaged_quantity = ?, missing_quantity = ?,
          is_active = ?, version = ?, updated_at = ?
        WHERE id = ?`
      ).run(
        next.name,
        next.totalStock,
        next.availableStock,
        next.issuedQuantity,
        next.returnedQuantity,
        next.damagedQuantity,
        next.missingQuantity,
        boolToDb(next.isActive),
        next.version,
        next.updatedAt,
        id
      );
      const updated = await materials.findById(id);
      if (!updated) throw new NotFoundError('Material not found after update');
      return updated;
    },
    async getParticipantMaterialSummary(participantId) {
      const map = await materials.getParticipantMaterialSummaries([participantId]);
      return (
        map.get(participantId) ?? {
          overallStatus: 'NOT_ISSUED',
          totalIssued: 0,
          totalReturned: 0,
          totalPending: 0,
          totalDamagedOrMissing: 0,
          items: [],
        }
      );
    },
    async getParticipantMaterialSummaries(participantIds) {
      const result = new Map<string, ParticipantMaterialSummary>();
      if (participantIds.length === 0) return result;
      const placeholders = participantIds.map(() => '?').join(',');
      const rows = db
        .prepare(
          `SELECT mt.participant_id, mt.material_id, m.name AS material_name,
            mt.transaction_type, mt.quantity, mt.transaction_at
          FROM material_transactions mt
          JOIN materials m ON m.id = mt.material_id
          WHERE mt.participant_id IN (${placeholders})
          ORDER BY mt.transaction_at ASC`
        )
        .all(...participantIds) as Array<{
        participant_id: string;
        material_id: string;
        material_name: string;
        transaction_type: string;
        quantity: number;
        transaction_at: string;
      }>;

      const grouped = new Map<string, typeof rows>();
      for (const r of rows) {
        const list = grouped.get(r.participant_id) ?? [];
        list.push(r);
        grouped.set(r.participant_id, list);
      }

      for (const pid of participantIds) {
        const list = grouped.get(pid) ?? [];
        result.set(pid, computeMaterialSummaryFromRows(list));
      }
      return result;
    },
  };

  const materialTransactions: IRepositories['materialTransactions'] = {
    async list(filters: MaterialTxFilterQuery): Promise<PaginatedResponse<MaterialTransactionRecord>> {
      const page = Math.max(1, filters.page ?? 1);
      const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 25));
      const where: string[] = ['1=1'];
      const params: unknown[] = [];

      if (filters.participantId) {
        where.push('mt.participant_id = ?');
        params.push(filters.participantId);
      }
      if (filters.materialId) {
        where.push('mt.material_id = ?');
        params.push(filters.materialId);
      }
      if (filters.universityId) {
        where.push('p.university_id = ?');
        params.push(filters.universityId);
      }
      if (filters.transactionType) {
        where.push('mt.transaction_type = ?');
        params.push(filters.transactionType);
      }

      const baseJoin = `
        FROM material_transactions mt
        JOIN materials m ON m.id = mt.material_id
        LEFT JOIN participants p ON p.id = mt.participant_id
        LEFT JOIN universities u ON u.id = p.university_id
        LEFT JOIN users usr ON usr.id = mt.performed_by
      `;
      const whereClause = `WHERE ${where.join(' AND ')}`;
      const countRow = db
        .prepare(`SELECT COUNT(*) AS cnt ${baseJoin} ${whereClause}`)
        .get(...params) as { cnt: number };
      const total = countRow.cnt;
      const offset = (page - 1) * pageSize;

      const rows = db
        .prepare(
          `SELECT mt.*, m.name AS material_name, p.participant_code, p.full_name AS participant_name,
            u.full_name AS university_name, usr.full_name AS performed_by_name
          ${baseJoin} ${whereClause}
          ORDER BY mt.transaction_at DESC, mt.created_at DESC
          LIMIT ? OFFSET ?`
        )
        .all(...params, pageSize, offset) as Record<string, unknown>[];

      return {
        items: rows.map(mapMaterialTxRow),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    },
    async create(tx) {
      db.prepare(
        `INSERT INTO material_transactions (
          id, participant_id, material_id, transaction_type, quantity, condition,
          transaction_at, recorded_at, performed_by, remarks, version, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        tx.id,
        tx.participantId,
        tx.materialId,
        tx.transactionType,
        tx.quantity,
        tx.condition,
        tx.transactionAt,
        tx.recordedAt,
        tx.performedBy,
        tx.remarks,
        tx.version,
        tx.createdAt
      );
      const row = db
        .prepare(
          `SELECT mt.*, m.name AS material_name, p.participant_code, p.full_name AS participant_name,
            u.full_name AS university_name, usr.full_name AS performed_by_name
          FROM material_transactions mt
          JOIN materials m ON m.id = mt.material_id
          LEFT JOIN participants p ON p.id = mt.participant_id
          LEFT JOIN universities u ON u.id = p.university_id
          LEFT JOIN users usr ON usr.id = mt.performed_by
          WHERE mt.id = ?`
        )
        .get(tx.id) as Record<string, unknown>;
      return mapMaterialTxRow(row);
    },
  };

  const corrections: IRepositories['corrections'] = {
    async list(filters) {
      const where: string[] = ['1=1'];
      const params: unknown[] = [];
      if (filters?.universityId) {
        where.push('cr.university_id = ?');
        params.push(filters.universityId);
      }
      if (filters?.status) {
        where.push('cr.status = ?');
        params.push(filters.status);
      }
      if (filters?.participantId) {
        where.push('cr.participant_id = ?');
        params.push(filters.participantId);
      }
      const rows = db
        .prepare(
          `SELECT cr.*, p.participant_code, p.full_name AS participant_name,
            u.full_name AS university_name,
            req.full_name AS requested_by_name,
            rev.full_name AS reviewed_by_name
          FROM correction_requests cr
          JOIN participants p ON p.id = cr.participant_id
          JOIN universities u ON u.id = cr.university_id
          LEFT JOIN users req ON req.id = cr.requested_by
          LEFT JOIN users rev ON rev.id = cr.reviewed_by
          WHERE ${where.join(' AND ')}
          ORDER BY cr.requested_at DESC`
        )
        .all(...params) as Record<string, unknown>[];
      return rows.map(mapCorrectionRow);
    },
    async findById(id) {
      const row = db
        .prepare(
          `SELECT cr.*, p.participant_code, p.full_name AS participant_name,
            u.full_name AS university_name,
            req.full_name AS requested_by_name,
            rev.full_name AS reviewed_by_name
          FROM correction_requests cr
          JOIN participants p ON p.id = cr.participant_id
          JOIN universities u ON u.id = cr.university_id
          LEFT JOIN users req ON req.id = cr.requested_by
          LEFT JOIN users rev ON rev.id = cr.reviewed_by
          WHERE cr.id = ?`
        )
        .get(id) as Record<string, unknown> | undefined;
      return row ? mapCorrectionRow(row) : null;
    },
    async create(req) {
      db.prepare(
        `INSERT INTO correction_requests (
          id, participant_id, university_id, field_name, existing_value, requested_value,
          reason, requested_by, requested_at, status, reviewed_by, reviewed_at, admin_remarks,
          version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.id,
        req.participantId,
        req.universityId,
        req.fieldName,
        req.existingValue,
        req.requestedValue,
        req.reason,
        req.requestedBy,
        req.requestedAt,
        req.status,
        req.reviewedBy,
        req.reviewedAt,
        req.adminRemarks,
        req.version,
        req.createdAt,
        req.updatedAt
      );
      const created = await corrections.findById(req.id);
      if (!created) throw new Error('Failed to load created correction request');
      return created;
    },
    async update(id, patch) {
      const existing = await corrections.findById(id);
      if (!existing) throw new NotFoundError('Correction request not found');
      const next = {
        ...existing,
        ...patch,
        version: existing.version + 1,
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
      };
      db.prepare(
        `UPDATE correction_requests SET
          status = ?, reviewed_by = ?, reviewed_at = ?, admin_remarks = ?,
          version = ?, updated_at = ?
        WHERE id = ?`
      ).run(
        next.status,
        next.reviewedBy,
        next.reviewedAt,
        next.adminRemarks,
        next.version,
        next.updatedAt,
        id
      );
      const updated = await corrections.findById(id);
      if (!updated) throw new NotFoundError('Correction request not found after update');
      return updated;
    },
  };

  const auditLogs: IRepositories['auditLogs'] = {
    async list(filters: AuditFilterQuery): Promise<PaginatedResponse<AuditLogRecord>> {
      const page = Math.max(1, filters.page ?? 1);
      const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 50));
      const where: string[] = ['1=1'];
      const params: unknown[] = [];

      if (filters.entityType) {
        where.push('entity_type = ?');
        params.push(filters.entityType);
      }
      if (filters.entityId) {
        where.push('entity_id = ?');
        params.push(filters.entityId);
      }
      if (filters.userId) {
        where.push('user_id = ?');
        params.push(filters.userId);
      }
      if (filters.action) {
        where.push('action = ?');
        params.push(filters.action);
      }

      const whereClause = `WHERE ${where.join(' AND ')}`;
      const countRow = db
        .prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereClause}`)
        .get(...params) as { cnt: number };
      const total = countRow.cnt;
      const offset = (page - 1) * pageSize;

      const rows = db
        .prepare(
          `SELECT * FROM audit_logs ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
        )
        .all(...params, pageSize, offset) as Record<string, unknown>[];

      return {
        items: rows.map((r) => ({
          id: String(r.id),
          userId: String(r.user_id),
          userRole: String(r.user_role),
          universityId: r.university_id ? String(r.university_id) : null,
          action: String(r.action),
          entityType: String(r.entity_type),
          entityId: String(r.entity_id),
          previousValue: r.previous_value ? String(r.previous_value) : null,
          updatedValue: r.updated_value ? String(r.updated_value) : null,
          reason: r.reason ? String(r.reason) : null,
          operationId: String(r.operation_id),
          createdAt: String(r.created_at),
        })),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    },
    async append(entry: AuditEntryInput): Promise<AuditLogRecord> {
      const id = uuidv4();
      const createdAt = new Date().toISOString();
      const prevStr =
        entry.previousValue !== null && entry.previousValue !== undefined
          ? JSON.stringify(entry.previousValue)
          : null;
      const nextStr =
        entry.updatedValue !== null && entry.updatedValue !== undefined
          ? JSON.stringify(entry.updatedValue)
          : null;

      db.prepare(
        `INSERT INTO audit_logs (
          id, user_id, user_role, university_id, action, entity_type, entity_id,
          previous_value, updated_value, reason, operation_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        entry.userId,
        entry.userRole,
        entry.universityId,
        entry.action,
        entry.entityType,
        entry.entityId,
        prevStr,
        nextStr,
        entry.reason ?? null,
        entry.operationId,
        createdAt
      );

      return {
        id,
        userId: entry.userId,
        userRole: entry.userRole,
        universityId: entry.universityId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        previousValue: prevStr,
        updatedValue: nextStr,
        reason: entry.reason ?? null,
        operationId: entry.operationId,
        createdAt,
      };
    },
  };

  const sync: IRepositories['sync'] = {
    async enqueue(entry: OutboxEntryInput) {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT OR IGNORE INTO sync_queue (
          operation_id, entity_type, entity_id, operation_type, record_version,
          base_version, payload, operator_id, status, retry_count, error_details, created_at, synced_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, NULL, ?, NULL)`
      ).run(
        entry.operationId,
        entry.entityType,
        entry.entityId,
        entry.operationType,
        entry.recordVersion,
        entry.baseVersion,
        JSON.stringify(entry.payload),
        entry.operatorId,
        now
      );
    },
    async listQueue(status, limit = 100) {
      const where = status ? 'WHERE status = ?' : '';
      const params: unknown[] = status ? [status, limit] : [limit];
      const rows = db
        .prepare(`SELECT * FROM sync_queue ${where} ORDER BY created_at ASC LIMIT ?`)
        .all(...params) as Record<string, unknown>[];
      return rows.map((r) => ({
        operationId: String(r.operation_id),
        entityType: String(r.entity_type),
        entityId: String(r.entity_id),
        operationType: String(r.operation_type),
        recordVersion: Number(r.record_version),
        baseVersion: Number(r.base_version),
        payload: String(r.payload),
        operatorId: String(r.operator_id),
        status: r.status as SyncStatus,
        retryCount: Number(r.retry_count),
        errorDetails: r.error_details ? String(r.error_details) : null,
        createdAt: String(r.created_at),
        syncedAt: r.synced_at ? String(r.synced_at) : null,
      }));
    },
    async updateQueueStatus(operationId, status, errorDetails = null, incrementRetry = false) {
      const syncedAt = status === SYNC_STATUSES.SYNCED ? new Date().toISOString() : null;
      db.prepare(
        `UPDATE sync_queue SET
          status = ?,
          error_details = ?,
          retry_count = retry_count + ?,
          synced_at = COALESCE(?, synced_at)
        WHERE operation_id = ?`
      ).run(status, errorDetails, incrementRetry ? 1 : 0, syncedAt, operationId);
    },
    async countQueueByStatus() {
      const rows = db
        .prepare('SELECT status, COUNT(*) AS cnt FROM sync_queue GROUP BY status')
        .all() as Array<{ status: SyncStatus; cnt: number }>;
      const counts: Record<SyncStatus, number> = {
        PENDING: 0,
        SYNCING: 0,
        SYNCED: 0,
        FAILED: 0,
        CONFLICT: 0,
      };
      for (const r of rows) {
        counts[r.status] = r.cnt;
      }
      return counts;
    },
    async getLastSyncedAt() {
      const row = db
        .prepare("SELECT MAX(synced_at) AS last_synced FROM sync_queue WHERE status = 'SYNCED'")
        .get() as { last_synced: string | null };
      return row.last_synced ?? null;
    },
    async listConflicts(status) {
      const where = status ? 'WHERE status = ?' : '';
      const params = status ? [status] : [];
      const rows = db
        .prepare(`SELECT * FROM sync_conflicts ${where} ORDER BY created_at DESC`)
        .all(...params) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        operationId: String(r.operation_id),
        entityType: String(r.entity_type),
        entityId: String(r.entity_id),
        localVersion: Number(r.local_version),
        cloudVersion: Number(r.cloud_version),
        localPayload: String(r.local_payload),
        cloudPayload: String(r.cloud_payload),
        status: r.status as SyncConflictRecord['status'],
        resolvedBy: r.resolved_by ? String(r.resolved_by) : null,
        resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
        resolutionNotes: r.resolution_notes ? String(r.resolution_notes) : null,
        createdAt: String(r.created_at),
      }));
    },
    async findConflictById(id) {
      const row = db
        .prepare('SELECT * FROM sync_conflicts WHERE id = ?')
        .get(id) as Record<string, unknown> | undefined;
      if (!row) return null;
      return {
        id: String(row.id),
        operationId: String(row.operation_id),
        entityType: String(row.entity_type),
        entityId: String(row.entity_id),
        localVersion: Number(row.local_version),
        cloudVersion: Number(row.cloud_version),
        localPayload: String(row.local_payload),
        cloudPayload: String(row.cloud_payload),
        status: row.status as SyncConflictRecord['status'],
        resolvedBy: row.resolved_by ? String(row.resolved_by) : null,
        resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
        resolutionNotes: row.resolution_notes ? String(row.resolution_notes) : null,
        createdAt: String(row.created_at),
      };
    },
    async createConflict(conflict) {
      db.prepare(
        `INSERT INTO sync_conflicts (
          id, operation_id, entity_type, entity_id, local_version, cloud_version,
          local_payload, cloud_payload, status, resolved_by, resolved_at, resolution_notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        conflict.id,
        conflict.operationId,
        conflict.entityType,
        conflict.entityId,
        conflict.localVersion,
        conflict.cloudVersion,
        conflict.localPayload,
        conflict.cloudPayload,
        conflict.status,
        conflict.resolvedBy,
        conflict.resolvedAt,
        conflict.resolutionNotes,
        conflict.createdAt
      );
      return conflict;
    },
    async resolveConflict(id, patch) {
      const existing = await sync.findConflictById(id);
      if (!existing) throw new NotFoundError('Sync conflict not found');
      db.prepare(
        `UPDATE sync_conflicts SET status = ?, resolved_by = ?, resolved_at = ?, resolution_notes = ? WHERE id = ?`
      ).run(patch.status, patch.resolvedBy, patch.resolvedAt, patch.resolutionNotes, id);
      const updated = await sync.findConflictById(id);
      if (!updated) throw new NotFoundError('Sync conflict not found');
      return updated;
    },
  };

  const settings: IRepositories['settings'] = {
    async getAll() {
      const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{
        key: string;
        value: string;
      }>;
      const map = new Map(rows.map((r) => [r.key, r.value]));
      return {
        deploymentMode: (map.get('deploymentMode') ?? DEPLOYMENT_MODES.LOCAL) as DeploymentMode,
        allocationAuthority: (map.get('allocationAuthority') ??
          ALLOCATION_AUTHORITIES.LOCAL_CAMPUS) as AllocationAuthority,
        releaseBedOnCheckout: map.get('releaseBedOnCheckout') !== 'false',
        allowSupervisorExport: map.get('allowSupervisorExport') !== 'false',
        allowOfflineAllocationPending: map.get('allowOfflineAllocationPending') !== 'false',
        championshipName:
          map.get('championshipName') ?? 'All India Inter-University Archery Championship',
        hostInstitution: map.get('hostInstitution') ?? 'Tezpur University',
        dataRetentionDays: Number(map.get('dataRetentionDays') ?? 365),
      };
    },
    async setMany(updates, updatedBy) {
      const now = new Date().toISOString();
      const stmt = db.prepare(
        `INSERT INTO app_settings (key, value, updated_by, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
      );
      for (const [k, v] of Object.entries(updates)) {
        if (v !== undefined) {
          stmt.run(k, String(v), updatedBy, now);
        }
      }
      return settings.getAll();
    },
  };

  return { materials, materialTransactions, corrections, auditLogs, sync, settings };
}
