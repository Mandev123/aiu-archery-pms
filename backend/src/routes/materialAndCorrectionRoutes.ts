import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  CORRECTION_STATUSES,
  ROLES,
  createCorrectionRequestSchema,
  createMaterialSchema,
  createMaterialTransactionSchema,
  reviewCorrectionRequestSchema,
} from '@aiu-pms/shared';
import { authenticate, getEffectiveUniversityScope, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getPrimaryDataStore } from '../repositories/factory.js';
import { recordMaterialTransactionTx } from '../services/materialService.js';
import { reviewCorrectionRequestTx } from '../services/participantService.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';

export const materialRoutes = Router();
export const materialTxRoutes = Router();
export const correctionRoutes = Router();

// Materials Master
materialRoutes.use(authenticate);
materialRoutes.get('/', async (req, res, next) => {
  try {
    const includeInactive = req.user!.role === ROLES.ADMIN && req.query.includeInactive === 'true';
    const list = await getPrimaryDataStore().getRepos().materials.list(includeInactive);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

materialRoutes.post(
  '/',
  requireRole(ROLES.ADMIN),
  validateBody(createMaterialSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const body = req.body;
      const created = await store.runTransaction(async (repos) => {
        const dup = await repos.materials.findByName(body.name);
        if (dup) throw new ConflictError(`Material "${body.name}" already exists`);
        const now = new Date().toISOString();
        const mat = await repos.materials.create({
          id: uuidv4(),
          name: body.name,
          totalStock: body.initialStock,
          availableStock: body.initialStock,
          issuedQuantity: 0,
          returnedQuantity: 0,
          damagedQuantity: 0,
          missingQuantity: 0,
          isActive: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
        if (body.initialStock > 0) {
          await repos.materialTransactions.create({
            id: uuidv4(),
            participantId: null,
            materialId: mat.id,
            transactionType: 'STOCK_ADDITION',
            quantity: body.initialStock,
            condition: 'NEW',
            transactionAt: now,
            recordedAt: now,
            performedBy: actor.id,
            remarks: 'Initial stock on material creation',
            version: 1,
            createdAt: now,
          });
        }
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: null,
          action: 'MATERIAL_TYPE_CREATED',
          entityType: 'material',
          entityId: mat.id,
          previousValue: null,
          updatedValue: mat,
          operationId: uuidv4(),
        });
        return mat;
      });
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

materialRoutes.patch('/:id', requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const updated = await store.runTransaction(async (repos) => {
      const existing = await repos.materials.findById(String(req.params.id));
      if (!existing) throw new NotFoundError('Material not found');
      const patch: Partial<typeof existing> = {};
      if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
        patch.name = req.body.name.trim();
      }
      if (typeof req.body?.isActive === 'boolean') {
        patch.isActive = req.body.isActive;
      }
      return repos.materials.update(existing.id, patch);
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// Material Transactions Ledger
materialTxRoutes.use(authenticate);
materialTxRoutes.get('/', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const universityId = getEffectiveUniversityScope(
      req.user!,
      typeof req.query.universityId === 'string' ? req.query.universityId : undefined
    );
    const list = await repos.materialTransactions.list({
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
      participantId: typeof req.query.participantId === 'string' ? req.query.participantId : undefined,
      materialId: typeof req.query.materialId === 'string' ? req.query.materialId : undefined,
      universityId,
      transactionType:
        typeof req.query.transactionType === 'string' ? req.query.transactionType : undefined,
    });
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

materialTxRoutes.post('/', validateBody(createMaterialTransactionSchema), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const created = await store.runTransaction((repos) =>
      recordMaterialTransactionTx(repos, req.body, req.user!)
    );
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// Correction Requests
correctionRoutes.use(authenticate);
correctionRoutes.get('/', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const universityId = getEffectiveUniversityScope(
      req.user!,
      typeof req.query.universityId === 'string' ? req.query.universityId : undefined
    );
    const list = await repos.corrections.list({
      universityId,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      participantId: typeof req.query.participantId === 'string' ? req.query.participantId : undefined,
    });
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

correctionRoutes.post('/', validateBody(createCorrectionRequestSchema), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const actor = req.user!;
    const body = req.body;
    const created = await store.runTransaction(async (repos) => {
      const participant = await repos.participants.findById(body.participantId);
      if (!participant) throw new NotFoundError('Participant not found');
      if (actor.role === ROLES.SUPERVISOR && participant.universityId !== actor.universityId) {
        throw new ForbiddenError('Cannot request corrections for another university participant');
      }

      const rawExisting = (participant as unknown as Record<string, unknown>)[body.fieldName];
      const existingValue = Array.isArray(rawExisting)
        ? rawExisting.join(', ')
        : String(rawExisting ?? '');
      const now = new Date().toISOString();

      const reqRecord = await repos.corrections.create({
        id: uuidv4(),
        participantId: participant.id,
        universityId: participant.universityId,
        fieldName: body.fieldName,
        existingValue,
        requestedValue: body.requestedValue,
        reason: body.reason,
        requestedBy: actor.id,
        requestedAt: now,
        status: CORRECTION_STATUSES.PENDING,
        reviewedBy: null,
        reviewedAt: null,
        adminRemarks: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });

      const opId = uuidv4();
      await repos.auditLogs.append({
        userId: actor.id,
        userRole: actor.role,
        universityId: participant.universityId,
        action: 'CORRECTION_REQUESTED',
        entityType: 'correction_request',
        entityId: reqRecord.id,
        previousValue: { [body.fieldName]: existingValue },
        updatedValue: { [body.fieldName]: body.requestedValue },
        reason: body.reason,
        operationId: opId,
      });
      await repos.sync.enqueue({
        operationId: opId,
        entityType: 'correction_requests',
        entityId: reqRecord.id,
        operationType: 'CREATE',
        recordVersion: 1,
        baseVersion: 0,
        payload: reqRecord as unknown as Record<string, unknown>,
        operatorId: actor.id,
      });
      return reqRecord;
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

correctionRoutes.post(
  '/:id/review',
  requireRole(ROLES.ADMIN),
  validateBody(reviewCorrectionRequestSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const reviewed = await store.runTransaction((repos) =>
        reviewCorrectionRequestTx(
          repos,
          String(req.params.id),
          req.body.decision,
          req.body.adminRemarks,
          req.user!
        )
      );
      res.json({ success: true, data: reviewed });
    } catch (err) {
      next(err);
    }
  }
);
