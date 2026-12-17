import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  ROLES,
  createSupervisorSchema,
  createUniversitySchema,
  normalizeUniversityName,
  updateSupervisorSchema,
  updateUniversitySchema,
} from '@aiu-pms/shared';
import { getFirebaseAuth } from '../config/firebase.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getPrimaryDataStore } from '../repositories/factory.js';
import { hashPassword } from '../utils/crypto.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';

export const universityRoutes = Router();
export const supervisorRoutes = Router();

// Universities: Admin manages, Supervisors can read only their own
universityRoutes.use(authenticate);

universityRoutes.get('/', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const actor = req.user!;
    if (actor.role === ROLES.SUPERVISOR) {
      if (!actor.universityId) return res.json({ success: true, data: [] });
      const u = await repos.universities.findById(actor.universityId);
      return res.json({ success: true, data: u ? [u] : [] });
    }
    const list = await repos.universities.list({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      state: typeof req.query.state === 'string' ? req.query.state : undefined,
      activeOnly: req.query.activeOnly === 'true',
    });
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

universityRoutes.get('/:id', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const actor = req.user!;
    if (actor.role === ROLES.SUPERVISOR && req.params.id !== actor.universityId) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Cannot access another university' },
      });
    }
    const univ = await repos.universities.findById(String(req.params.id));
    if (!univ) throw new NotFoundError('University not found');
    res.json({ success: true, data: univ });
  } catch (err) {
    next(err);
  }
});

universityRoutes.post(
  '/',
  requireRole(ROLES.ADMIN),
  validateBody(createUniversitySchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const body = req.body;
      const normalized = normalizeUniversityName(body.fullName);

      const created = await store.runTransaction(async (repos) => {
        const dupName = await repos.universities.findByNormalizedName(normalized);
        if (dupName) {
          throw new ConflictError(
            `A university with a matching name already exists (${dupName.fullName})`
          );
        }
        const dupCode = await repos.universities.findByCode(body.code);
        if (dupCode) {
          throw new ConflictError(`University code "${body.code}" already exists`);
        }

        const now = new Date().toISOString();
        const univ = await repos.universities.create({
          id: uuidv4(),
          code: body.code,
          fullName: body.fullName,
          normalizedName: normalized,
          shortName: body.shortName,
          state: body.state,
          city: body.city,
          officialEmail: body.officialEmail,
          contactNumber: body.contactNumber,
          teamManagerName: body.teamManagerName,
          teamManagerContact: body.teamManagerContact,
          expectedParticipants: body.expectedParticipants,
          registrationStatus: body.registrationStatus,
          isActive: true,
          remarks: body.remarks ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        });

        const opId = uuidv4();
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: univ.id,
          action: 'UNIVERSITY_CREATED',
          entityType: 'university',
          entityId: univ.id,
          previousValue: null,
          updatedValue: univ,
          operationId: opId,
        });
        await repos.sync.enqueue({
          operationId: opId,
          entityType: 'universities',
          entityId: univ.id,
          operationType: 'CREATE',
          recordVersion: univ.version,
          baseVersion: 0,
          payload: univ as unknown as Record<string, unknown>,
          operatorId: actor.id,
        });
        return univ;
      });

      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

universityRoutes.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateBody(updateUniversitySchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const body = req.body;
      const updated = await store.runTransaction(async (repos) => {
        const existing = await repos.universities.findById(String(req.params.id));
        if (!existing) throw new NotFoundError('University not found');

        const patch: Record<string, unknown> = { ...body };
        if (body.fullName) {
          const normalized = normalizeUniversityName(body.fullName);
          const dup = await repos.universities.findByNormalizedName(normalized);
          if (dup && dup.id !== existing.id) {
            throw new ConflictError(`University name conflicts with ${dup.fullName}`);
          }
          patch.normalizedName = normalized;
        }
        if (body.code && body.code !== existing.code) {
          const dupCode = await repos.universities.findByCode(body.code);
          if (dupCode && dupCode.id !== existing.id) {
            throw new ConflictError(`University code "${body.code}" already exists`);
          }
        }

        const nextUniv = await repos.universities.update(existing.id, patch);
        const opId = uuidv4();
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: existing.id,
          action: 'UNIVERSITY_UPDATED',
          entityType: 'university',
          entityId: existing.id,
          previousValue: existing,
          updatedValue: nextUniv,
          operationId: opId,
        });
        await repos.sync.enqueue({
          operationId: opId,
          entityType: 'universities',
          entityId: existing.id,
          operationType: 'UPDATE',
          recordVersion: nextUniv.version,
          baseVersion: existing.version,
          payload: nextUniv as unknown as Record<string, unknown>,
          operatorId: actor.id,
        });
        return nextUniv;
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

universityRoutes.get('/:id/participants', requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const result = await repos.participants.list({
      universityId: String(req.params.id),
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 100),
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

universityRoutes.get('/:id/supervisors', requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const list = await repos.users.listSupervisors(String(req.params.id));
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

// Supervisors: Admin only
supervisorRoutes.use(authenticate, requireRole(ROLES.ADMIN));

supervisorRoutes.get('/', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const list = await repos.users.listSupervisors(
      typeof req.query.universityId === 'string' ? req.query.universityId : undefined
    );
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

supervisorRoutes.post('/', validateBody(createSupervisorSchema), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const actor = req.user!;
    const body = req.body;

    const created = await store.runTransaction(async (repos) => {
      const univ = await repos.universities.findById(body.universityId);
      if (!univ || !univ.isActive) {
        throw new BadRequestError('Assigned university does not exist or is inactive');
      }
      const existingEmail = await repos.users.findByEmail(body.email);
      if (existingEmail) {
        throw new ConflictError(`An account with email ${body.email} already exists`);
      }

      let firebaseUid: string | null = null;
      let resetLink: string | null = null;
      const fbAuth = getFirebaseAuth();
      if (fbAuth) {
        try {
          const fbUser = await fbAuth.createUser({
            email: body.email,
            displayName: body.fullName,
            password: body.password,
          });
          await fbAuth.setCustomUserClaims(fbUser.uid, {
            role: ROLES.SUPERVISOR,
            universityId: univ.id,
          });
          firebaseUid = fbUser.uid;
          if (!body.password) {
            resetLink = await fbAuth.generatePasswordResetLink(body.email);
          }
        } catch (err) {
          throw new BadRequestError(
            `Failed to create Firebase Auth account: ${err instanceof Error ? err.message : 'error'}`
          );
        }
      }

      const now = new Date().toISOString();
      const user = await repos.users.create({
        id: uuidv4(),
        firebaseUid,
        fullName: body.fullName,
        email: body.email,
        contactNumber: body.contactNumber,
        role: ROLES.SUPERVISOR,
        universityId: univ.id,
        passwordHash: body.password ? hashPassword(body.password) : null,
        isActive: true,
        lastLoginAt: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });

      const opId = uuidv4();
      await repos.auditLogs.append({
        userId: actor.id,
        userRole: actor.role,
        universityId: univ.id,
        action: 'SUPERVISOR_CREATED',
        entityType: 'user',
        entityId: user.id,
        previousValue: null,
        updatedValue: user,
        operationId: opId,
      });
      await repos.sync.enqueue({
        operationId: opId,
        entityType: 'users',
        entityId: user.id,
        operationType: 'CREATE',
        recordVersion: user.version,
        baseVersion: 0,
        payload: user as unknown as Record<string, unknown>,
        operatorId: actor.id,
      });

      return { user, activationLinkGenerated: Boolean(resetLink) };
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

supervisorRoutes.patch('/:id', validateBody(updateSupervisorSchema), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const actor = req.user!;
    const body = req.body;

    const updated = await store.runTransaction(async (repos) => {
      const existing = await repos.users.findById(String(req.params.id));
      if (!existing || existing.role !== ROLES.SUPERVISOR) {
        throw new NotFoundError('Supervisor account not found');
      }
      if (body.universityId) {
        const univ = await repos.universities.findById(body.universityId);
        if (!univ || !univ.isActive) {
          throw new BadRequestError('Assigned university is invalid or inactive');
        }
      }

      const nextUser = await repos.users.update(existing.id, body);
      const fbAuth = getFirebaseAuth();
      if (fbAuth && existing.firebaseUid) {
        await fbAuth.setCustomUserClaims(existing.firebaseUid, {
          role: ROLES.SUPERVISOR,
          universityId: nextUser.universityId,
        });
        if (body.isActive !== undefined) {
          await fbAuth.updateUser(existing.firebaseUid, { disabled: !body.isActive });
        }
      }

      const opId = uuidv4();
      await repos.auditLogs.append({
        userId: actor.id,
        userRole: actor.role,
        universityId: nextUser.universityId,
        action: body.isActive === false ? 'ACCOUNT_DEACTIVATED' : 'SUPERVISOR_UPDATED',
        entityType: 'user',
        entityId: existing.id,
        previousValue: { isActive: existing.isActive, universityId: existing.universityId },
        updatedValue: { isActive: nextUser.isActive, universityId: nextUser.universityId },
        operationId: opId,
      });
      return nextUser;
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

supervisorRoutes.post('/:id/reset-password', async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const actor = req.user!;
    const newPassword =
      typeof req.body?.newPassword === 'string' && req.body.newPassword.length >= 8
        ? req.body.newPassword
        : null;

    const result = await store.runTransaction(async (repos) => {
      const existing = await repos.users.findById(String(req.params.id));
      if (!existing || existing.role !== ROLES.SUPERVISOR) {
        throw new NotFoundError('Supervisor account not found');
      }

      const fbAuth = getFirebaseAuth();
      let firebaseResetLink: string | null = null;
      if (fbAuth && existing.firebaseUid) {
        if (newPassword) {
          await fbAuth.updateUser(existing.firebaseUid, { password: newPassword });
        } else {
          firebaseResetLink = await fbAuth.generatePasswordResetLink(existing.email);
        }
      }

      if (newPassword) {
        await repos.users.update(existing.id, { passwordHash: hashPassword(newPassword) });
      }

      await repos.auditLogs.append({
        userId: actor.id,
        userRole: actor.role,
        universityId: existing.universityId,
        action: 'SUPERVISOR_PASSWORD_RESET',
        entityType: 'user',
        entityId: existing.id,
        previousValue: null,
        updatedValue: { resetMethod: newPassword ? 'admin_set' : 'reset_link' },
        operationId: uuidv4(),
      });

      return {
        resetInitiated: true,
        hasFirebaseResetLink: Boolean(firebaseResetLink),
      };
    });

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

supervisorRoutes.get('/:id/activity', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const logs = await repos.auditLogs.list({
      userId: String(req.params.id),
      page: 1,
      pageSize: 50,
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
});
