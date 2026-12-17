import { Router } from 'express';
import multer from 'multer';
import {
  ROLES,
  createParticipantSchema,
  updateParticipantSchema,
  type ArcheryCategoryCode,
} from '@aiu-pms/shared';
import {
  authenticate,
  getEffectiveUniversityScope,
  requireRole,
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getPrimaryDataStore } from '../repositories/factory.js';
import {
  commitImportRows,
  generateImportTemplateWorkbook,
  parseAndValidateImportFile,
  type ParsedImportRow,
} from '../services/importService.js';
import {
  archiveParticipantTx,
  registerParticipantTx,
  updateParticipantTx,
} from '../services/participantService.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(authenticate);

// List participants with server-side pagination and university isolation
router.get('/', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const actor = req.user!;
    const requestedUniv =
      typeof req.query.universityId === 'string' && req.query.universityId
        ? req.query.universityId
        : undefined;
    const effectiveUnivId = getEffectiveUniversityScope(actor, requestedUniv);

    const result = await repos.participants.list({
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      universityId: effectiveUnivId,
      gender: typeof req.query.gender === 'string' ? req.query.gender : undefined,
      participantType:
        typeof req.query.participantType === 'string' ? req.query.participantType : undefined,
      category:
        typeof req.query.category === 'string'
          ? (req.query.category as ArcheryCategoryCode)
          : undefined,
      hostelId: typeof req.query.hostelId === 'string' ? req.query.hostelId : undefined,
      roomId: typeof req.query.roomId === 'string' ? req.query.roomId : undefined,
      stayStatus: typeof req.query.stayStatus === 'string' ? req.query.stayStatus : undefined,
      materialStatus:
        typeof req.query.materialStatus === 'string' ? req.query.materialStatus : undefined,
      verificationStatus:
        typeof req.query.verificationStatus === 'string'
          ? req.query.verificationStatus
          : undefined,
      sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : 'createdAt',
      sortDir: req.query.sortDir === 'asc' ? 'asc' : 'desc',
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// Download bulk import Excel template
router.get('/import/template', async (_req, res, next) => {
  try {
    const buf = await generateImportTemplateWorkbook();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="aiu_pms_participant_import_template.xlsx"');
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

// Preview bulk import file with row-level validation
router.post('/import/preview', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new BadRequestError('Upload an Excel (.xlsx) or CSV (.csv) file');
    }
    const repos = getPrimaryDataStore().getRepos();
    const preview = await parseAndValidateImportFile(
      repos,
      req.file.buffer,
      req.file.originalname,
      req.user!
    );
    res.json({ success: true, data: preview });
  } catch (err) {
    next(err);
  }
});

// Confirm and commit validated bulk import rows
router.post('/import/confirm', async (req, res, next) => {
  try {
    const rows = req.body?.rows as ParsedImportRow[] | undefined;
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new BadRequestError('No validated rows provided for import');
    }
    const store = getPrimaryDataStore();
    const result = await commitImportRows(store, rows, req.user!);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const actor = req.user!;
    const participant = await repos.participants.findById(String(req.params.id));
    if (!participant) throw new NotFoundError('Participant not found');
    if (actor.role === ROLES.SUPERVISOR && participant.universityId !== actor.universityId) {
      throw new ForbiddenError('Cannot access participant from another university');
    }
    res.json({ success: true, data: participant });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createParticipantSchema), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const created = await store.runTransaction((repos) =>
      registerParticipantTx(repos, req.body, req.user!)
    );
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// Edit participant: STRICTLY ADMIN ONLY
router.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateBody(updateParticipantSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const updated = await store.runTransaction((repos) =>
        updateParticipantTx(repos, String(req.params.id), req.body, req.user!)
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Verify participant: STRICTLY ADMIN ONLY
router.post('/:id/verify', requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const status = req.body?.status === 'REJECTED' ? 'REJECTED' : 'VERIFIED';
    const store = getPrimaryDataStore();
    const updated = await store.runTransaction((repos) =>
      updateParticipantTx(
        repos,
        String(req.params.id),
        { verificationStatus: status, remarks: req.body?.remarks },
        req.user!,
        `Verification status set to ${status}`
      )
    );
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// Archive / delete participant: STRICTLY ADMIN ONLY
router.delete('/:id', requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    await store.runTransaction((repos) =>
      archiveParticipantTx(
        repos,
        String(req.params.id),
        req.user!,
        typeof req.body?.reason === 'string' ? req.body.reason : 'Archived by administrator'
      )
    );
    res.json({ success: true, data: { archived: true } });
  } catch (err) {
    next(err);
  }
});

export default router;
