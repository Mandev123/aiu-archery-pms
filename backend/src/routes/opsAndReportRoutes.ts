import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import {
  ROLES,
  resolveConflictSchema,
  updateSettingsSchema,
} from '@aiu-pms/shared';
import { config } from '../config/env.js';
import { getSqliteDb } from '../database/sqlite.js';
import { authenticate, getEffectiveUniversityScope, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getPrimaryDataStore } from '../repositories/factory.js';
import {
  REPORT_TYPES,
  generateReportFile,
  type ExportFormat,
  type ReportType,
} from '../services/reportService.js';
import {
  getSyncStatusSummary,
  processIncomingSyncOperationToFirestore,
  pullCloudUpdatesToLocal,
  resolveSyncConflictTx,
  runSyncBatch,
} from '../sync/syncEngine.js';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export const dashboardRoutes = Router();
export const reportRoutes = Router();
export const auditLogRoutes = Router();
export const syncRoutes = Router();
export const settingsRoutes = Router();
export const healthRoutes = Router();

// Health check (unauthenticated, exposes no secrets)
healthRoutes.get('/', async (_req, res) => {
  const store = getPrimaryDataStore();
  const dbOk = await store.isHealthy();
  res.status(dbOk ? 200 : 503).json({
    success: true,
    data: {
      status: dbOk ? 'ok' : 'degraded',
      adapter: store.adapterName,
      deploymentMode: config.deploymentMode,
      timestamp: new Date().toISOString(),
    },
  });
});

// Dashboard
dashboardRoutes.use(authenticate);
dashboardRoutes.get('/admin', requireRole(ROLES.ADMIN), async (_req, res, next) => {
  try {
    const stats = await getPrimaryDataStore().getRepos().dashboard.getAdminStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
});

dashboardRoutes.get('/supervisor', requireRole(ROLES.SUPERVISOR, ROLES.ADMIN), async (req, res, next) => {
  try {
    const actor = req.user!;
    const requested = typeof req.query.universityId === 'string' ? req.query.universityId : undefined;
    const universityId = getEffectiveUniversityScope(actor, requested);
    if (!universityId) {
      throw new BadRequestError('universityId is required');
    }
    const stats = await getPrimaryDataStore()
      .getRepos()
      .dashboard.getSupervisorStats(universityId);
    res.json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
});

// Reports
reportRoutes.use(authenticate);
reportRoutes.get('/download', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const actor = req.user!;
    const settings = await repos.settings.getAll();

    if (actor.role === ROLES.SUPERVISOR && !settings.allowSupervisorExport) {
      throw new ForbiddenError('Administrator has disabled report exports for supervisors');
    }

    const reportType = String(req.query.reportType ?? 'complete_participants') as ReportType;
    const format = String(req.query.format ?? 'xlsx') as ExportFormat;

    if (!REPORT_TYPES.includes(reportType)) {
      throw new BadRequestError('Invalid reportType');
    }
    if (!['xlsx', 'csv', 'pdf'].includes(format)) {
      throw new BadRequestError('format must be xlsx, csv, or pdf');
    }

    if (
      actor.role === ROLES.SUPERVISOR &&
      reportType === 'hostel_occupancy'
    ) {
      throw new ForbiddenError('Supervisors cannot export hostel-wide occupancy reports');
    }

    const universityId =
      actor.role === ROLES.SUPERVISOR
        ? actor.universityId!
        : typeof req.query.universityId === 'string' && req.query.universityId
          ? req.query.universityId
          : undefined;

    const file = await generateReportFile(repos, {
      reportType,
      format,
      universityId,
      gender: typeof req.query.gender === 'string' ? req.query.gender : undefined,
      participantType:
        typeof req.query.participantType === 'string' ? req.query.participantType : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      hostelId: typeof req.query.hostelId === 'string' ? req.query.hostelId : undefined,
      roomId: typeof req.query.roomId === 'string' ? req.query.roomId : undefined,
      stayStatus: typeof req.query.stayStatus === 'string' ? req.query.stayStatus : undefined,
      verificationStatus:
        typeof req.query.verificationStatus === 'string'
          ? req.query.verificationStatus
          : undefined,
    });

    await repos.auditLogs.append({
      userId: actor.id,
      userRole: actor.role,
      universityId: universityId ?? null,
      action: 'REPORT_EXPORTED',
      entityType: 'report',
      entityId: `${reportType}.${format}`,
      previousValue: null,
      updatedValue: { reportType, format, universityId: universityId ?? 'ALL' },
      operationId: crypto.randomUUID(),
    });

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  } catch (err) {
    next(err);
  }
});

// Audit Logs (Admin only)
auditLogRoutes.use(authenticate, requireRole(ROLES.ADMIN));
auditLogRoutes.get('/', async (req, res, next) => {
  try {
    const result = await getPrimaryDataStore()
      .getRepos()
      .auditLogs.list({
        page: Number(req.query.page ?? 1),
        pageSize: Number(req.query.pageSize ?? 50),
        entityType: typeof req.query.entityType === 'string' ? req.query.entityType : undefined,
        entityId: typeof req.query.entityId === 'string' ? req.query.entityId : undefined,
        userId: typeof req.query.userId === 'string' ? req.query.userId : undefined,
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
      });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// Sync Engine Routes
// Cloud ingest endpoint authenticated by shared sync secret (for campus -> Cloud Run hybrid sync)
syncRoutes.post('/ingest', async (req, res, next) => {
  try {
    const secret = req.headers['x-sync-secret'];
    if (
      typeof secret !== 'string' ||
      secret.length !== config.syncSharedSecret.length ||
      !crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(config.syncSharedSecret))
    ) {
      throw new UnauthorizedError('Invalid synchronization shared secret');
    }
    const result = await processIncomingSyncOperationToFirestore(req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

syncRoutes.use(authenticate, requireRole(ROLES.ADMIN));
syncRoutes.get('/status', async (_req, res, next) => {
  try {
    const summary = await getSyncStatusSummary();
    res.json({ success: true, data: summary });
  } catch (err) {
    next(err);
  }
});

syncRoutes.post('/run', async (_req, res, next) => {
  try {
    const pushResult = await runSyncBatch({ retryFailed: false });
    const pullResult = await pullCloudUpdatesToLocal();
    res.json({
      success: true,
      data: {
        ...pushResult,
        pulled: pullResult.pulled,
        pullConflicts: pullResult.conflicts,
      },
    });
  } catch (err) {
    next(err);
  }
});

syncRoutes.post('/retry-failed', async (_req, res, next) => {
  try {
    const result = await runSyncBatch({ retryFailed: true });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

syncRoutes.get('/conflicts', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const list = await getPrimaryDataStore().getRepos().sync.listConflicts(status);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

syncRoutes.post(
  '/conflicts/:id/resolve',
  validateBody(resolveConflictSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const resolved = await store.runTransaction((repos) =>
        resolveSyncConflictTx(repos, String(req.params.id), req.body, req.user!)
      );
      res.json({ success: true, data: resolved });
    } catch (err) {
      next(err);
    }
  }
);

syncRoutes.get('/backup', async (_req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    if (store.adapterName !== 'sqlite') {
      throw new BadRequestError('SQLite backup download is only available in local/hybrid SQLite mode');
    }
    const tmpFile = path.join(os.tmpdir(), `aiu-pms-backup-${Date.now()}.db`);
    const db = getSqliteDb();
    await db.backup(tmpFile);
    const buf = fs.readFileSync(tmpFile);
    fs.unlinkSync(tmpFile);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="aiu-pms-backup-${new Date().toISOString().slice(0, 10)}.db"`
    );
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

// Settings
settingsRoutes.use(authenticate);
settingsRoutes.get('/', async (_req, res, next) => {
  try {
    const settings = await getPrimaryDataStore().getRepos().settings.getAll();
    res.json({ success: true, data: settings });
  } catch (err) {
    next(err);
  }
});

settingsRoutes.patch(
  '/',
  requireRole(ROLES.ADMIN),
  validateBody(updateSettingsSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const updated = await store.runTransaction(async (repos) => {
        const prev = await repos.settings.getAll();
        const updates: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.body)) {
          if (v !== undefined) updates[k] = String(v);
        }
        const nextSettings = await repos.settings.setMany(updates, actor.id);
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: null,
          action: 'SETTINGS_UPDATED',
          entityType: 'app_settings',
          entityId: 'global',
          previousValue: prev,
          updatedValue: nextSettings,
          operationId: crypto.randomUUID(),
        });
        return nextSettings;
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);
