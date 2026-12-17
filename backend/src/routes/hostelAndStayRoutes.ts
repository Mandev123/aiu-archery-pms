import { Router } from 'express';
import ExcelJS from 'exceljs';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import {
  BED_OCCUPANCY_STATUSES,
  HOSTEL_TYPES,
  ROLES,
  ROOM_AVAILABILITY_STATUSES,
  allocateAccommodationSchema,
  bulkCreateRoomsSchema,
  checkInSchema,
  checkOutSchema,
  createHostelSchema,
  createRoomSchema,
  updateBedSchema,
  updateHostelSchema,
  updateRoomSchema,
  type BedRecord,
  type HostelType,
} from '@aiu-pms/shared';
import { authenticate, getEffectiveUniversityScope, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getPrimaryDataStore } from '../repositories/factory.js';
import { allocateAccommodationTx, releaseAllocationInternal } from '../services/accommodationService.js';
import { recordCheckInTx, recordCheckOutTx } from '../services/stayService.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024 } });

export const categoryRoutes = Router();
export const hostelRoutes = Router();
export const roomRoutes = Router();
export const bedRoutes = Router();
export const allocationRoutes = Router();
export const checkInRoutes = Router();
export const checkOutRoutes = Router();

categoryRoutes.use(authenticate);
categoryRoutes.get('/', async (_req, res, next) => {
  try {
    const list = await getPrimaryDataStore().getRepos().categories.list();
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

// Hostels
hostelRoutes.use(authenticate);
hostelRoutes.get('/', async (req, res, next) => {
  try {
    const includeInactive = req.user!.role === ROLES.ADMIN && req.query.includeInactive === 'true';
    const list = await getPrimaryDataStore().getRepos().hostels.list(includeInactive);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

hostelRoutes.post(
  '/',
  requireRole(ROLES.ADMIN),
  validateBody(createHostelSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const body = req.body;
      const created = await store.runTransaction(async (repos) => {
        const dup = await repos.hostels.findByName(body.name);
        if (dup) throw new ConflictError(`Hostel "${body.name}" already exists`);
        const now = new Date().toISOString();
        const hostel = await repos.hostels.create({
          id: uuidv4(),
          name: body.name,
          hostelType: body.hostelType,
          totalRooms: 0,
          totalCapacity: 0,
          supervisorName: body.supervisorName,
          supervisorContact: body.supervisorContact,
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
          universityId: null,
          action: 'HOSTEL_CREATED',
          entityType: 'hostel',
          entityId: hostel.id,
          previousValue: null,
          updatedValue: hostel,
          operationId: opId,
        });
        await repos.sync.enqueue({
          operationId: opId,
          entityType: 'hostels',
          entityId: hostel.id,
          operationType: 'CREATE',
          recordVersion: 1,
          baseVersion: 0,
          payload: hostel as unknown as Record<string, unknown>,
          operatorId: actor.id,
        });
        return hostel;
      });
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

hostelRoutes.post(
  '/import',
  requireRole(ROLES.ADMIN),
  upload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) throw new BadRequestError('Upload an Excel or CSV file of hostels');
      const rows: Array<{
        name: string;
        hostelType: HostelType;
        supervisorName: string;
        supervisorContact: string;
        remarks?: string;
      }> = [];

      if (req.file.originalname.toLowerCase().endsWith('.csv')) {
        const lines = req.file.buffer
          .toString('utf8')
          .split(/\r?\n/)
          .filter((l) => l.trim().length > 0);
        for (let i = 1; i < lines.length; i++) {
          const [name = '', hostelType = 'COED', supervisorName = '', supervisorContact = '', remarks = ''] =
            lines[i]!.split(',').map((s) => s.trim());
          if (name) {
            rows.push({
              name,
              hostelType: (Object.values(HOSTEL_TYPES).includes(hostelType as HostelType)
                ? hostelType
                : 'COED') as HostelType,
              supervisorName: supervisorName || 'Hostel Warden',
              supervisorContact: supervisorContact || '+91-0000000000',
              remarks,
            });
          }
        }
      } else {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(req.file.buffer as unknown as ArrayBuffer);
        const sheet = wb.worksheets[0];
        if (!sheet) throw new BadRequestError('Invalid Excel workbook');
        for (let r = 2; r <= sheet.rowCount; r++) {
          const row = sheet.getRow(r);
          const name = row.getCell(1).text.trim();
          const hostelType = row.getCell(2).text.trim().toUpperCase();
          const supervisorName = row.getCell(3).text.trim();
          const supervisorContact = row.getCell(4).text.trim();
          const remarks = row.getCell(5).text.trim();
          if (name) {
            rows.push({
              name,
              hostelType: (Object.values(HOSTEL_TYPES).includes(hostelType as HostelType)
                ? hostelType
                : 'COED') as HostelType,
              supervisorName: supervisorName || 'Hostel Warden',
              supervisorContact: supervisorContact || '+91-0000000000',
              remarks,
            });
          }
        }
      }

      if (rows.length === 0) throw new BadRequestError('No valid hostel rows found in file');

      const store = getPrimaryDataStore();
      const actor = req.user!;
      const created = await store.runTransaction(async (repos) => {
        const list = [];
        const now = new Date().toISOString();
        for (const r of rows) {
          const existing = await repos.hostels.findByName(r.name);
          if (existing) continue;
          const h = await repos.hostels.create({
            id: uuidv4(),
            name: r.name,
            hostelType: r.hostelType,
            totalRooms: 0,
            totalCapacity: 0,
            supervisorName: r.supervisorName,
            supervisorContact: r.supervisorContact,
            isActive: true,
            remarks: r.remarks ?? null,
            version: 1,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          });
          list.push(h);
        }
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: null,
          action: 'HOSTELS_IMPORTED',
          entityType: 'hostel',
          entityId: 'bulk',
          previousValue: null,
          updatedValue: { importedCount: list.length },
          operationId: uuidv4(),
        });
        return list;
      });

      res.status(201).json({ success: true, data: { importedCount: created.length, hostels: created } });
    } catch (err) {
      next(err);
    }
  }
);

hostelRoutes.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateBody(updateHostelSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const updated = await store.runTransaction(async (repos) => {
        const existing = await repos.hostels.findById(String(req.params.id));
        if (!existing) throw new NotFoundError('Hostel not found');
        if (req.body.isActive === false) {
          const active = await repos.hostels.countActiveAllocations(existing.id);
          if (active > 0) {
            throw new ConflictError(
              `Cannot deactivate hostel with ${active} active participant allocation(s)`
            );
          }
        }
        const nextH = await repos.hostels.update(existing.id, req.body);
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: null,
          action: 'HOSTEL_UPDATED',
          entityType: 'hostel',
          entityId: existing.id,
          previousValue: existing,
          updatedValue: nextH,
          operationId: uuidv4(),
        });
        return nextH;
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

hostelRoutes.delete('/:id', requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const actor = req.user!;
    await store.runTransaction(async (repos) => {
      const existing = await repos.hostels.findById(String(req.params.id));
      if (!existing) throw new NotFoundError('Hostel not found');
      const active = await repos.hostels.countActiveAllocations(existing.id);
      if (active > 0) {
        throw new ConflictError(
          `Cannot delete hostel: ${active} active participant allocation(s) exist`
        );
      }
      const now = new Date().toISOString();
      await repos.hostels.update(existing.id, { deletedAt: now, isActive: false, updatedAt: now });
      await repos.auditLogs.append({
        userId: actor.id,
        userRole: actor.role,
        universityId: null,
        action: 'HOSTEL_DELETED',
        entityType: 'hostel',
        entityId: existing.id,
        previousValue: existing,
        updatedValue: { deletedAt: now },
        operationId: uuidv4(),
      });
    });
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// Rooms
roomRoutes.use(authenticate);
roomRoutes.get('/', async (req, res, next) => {
  try {
    const hostelId = typeof req.query.hostelId === 'string' ? req.query.hostelId : undefined;
    const onlyAvailable = req.query.onlyAvailable === 'true';
    const list = await getPrimaryDataStore().getRepos().rooms.list(hostelId, onlyAvailable);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

roomRoutes.post(
  '/',
  requireRole(ROLES.ADMIN),
  validateBody(createRoomSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const body = req.body;
      const created = await store.runTransaction(async (repos) => {
        const hostel = await repos.hostels.findById(body.hostelId);
        if (!hostel) throw new NotFoundError('Hostel not found');
        const dup = await repos.rooms.findByHostelAndNumber(hostel.id, body.roomNumber);
        if (dup) throw new ConflictError(`Room ${body.roomNumber} already exists in ${hostel.name}`);

        const now = new Date().toISOString();
        const room = await repos.rooms.create({
          id: uuidv4(),
          hostelId: hostel.id,
          roomNumber: body.roomNumber,
          floor: body.floor ?? null,
          maxCapacity: body.maxCapacity,
          occupiedCapacity: 0,
          availabilityStatus: body.availabilityStatus,
          remarks: body.remarks ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        });

        if (body.autoGenerateBeds) {
          const bedLabels = ['A', 'B'];
          const bedsToCreate: BedRecord[] = [];
          for (let i = 0; i < Math.min(2, body.maxCapacity); i++) {
            bedsToCreate.push({
              id: uuidv4(),
              roomId: room.id,
              bedNumber: bedLabels[i]!,
              occupancyStatus: BED_OCCUPANCY_STATUSES.AVAILABLE,
              version: 1,
              createdAt: now,
              updatedAt: now,
            });
          }
          await repos.beds.createMany(bedsToCreate);
        }

        await repos.hostels.recomputeTotals(hostel.id);
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: null,
          action: 'ROOM_CREATED',
          entityType: 'room',
          entityId: room.id,
          previousValue: null,
          updatedValue: room,
          operationId: uuidv4(),
        });
        return room;
      });
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

roomRoutes.post(
  '/bulk',
  requireRole(ROLES.ADMIN),
  validateBody(bulkCreateRoomsSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const body = req.body;
      const createdRooms = await store.runTransaction(async (repos) => {
        const hostel = await repos.hostels.findById(body.hostelId);
        if (!hostel) throw new NotFoundError('Hostel not found');

        const now = new Date().toISOString();
        const created = [];
        for (let i = 0; i < body.count; i++) {
          const roomNumber = `${body.prefix}${body.startNumber + i}`;
          const existing = await repos.rooms.findByHostelAndNumber(hostel.id, roomNumber);
          if (existing) continue;
          const room = await repos.rooms.create({
            id: uuidv4(),
            hostelId: hostel.id,
            roomNumber,
            floor: body.floor ?? null,
            maxCapacity: body.maxCapacity,
            occupiedCapacity: 0,
            availabilityStatus: ROOM_AVAILABILITY_STATUSES.AVAILABLE,
            remarks: null,
            version: 1,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          });
          if (body.autoGenerateBeds) {
            const bedLabels = ['A', 'B'];
            const bedsList: BedRecord[] = [];
            for (let b = 0; b < Math.min(2, body.maxCapacity); b++) {
              bedsList.push({
                id: uuidv4(),
                roomId: room.id,
                bedNumber: bedLabels[b]!,
                occupancyStatus: BED_OCCUPANCY_STATUSES.AVAILABLE,
                version: 1,
                createdAt: now,
                updatedAt: now,
              });
            }
            await repos.beds.createMany(bedsList);
          }
          created.push(room);
        }
        await repos.hostels.recomputeTotals(hostel.id);
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: null,
          action: 'ROOMS_BULK_CREATED',
          entityType: 'room',
          entityId: hostel.id,
          previousValue: null,
          updatedValue: { createdCount: created.length },
          operationId: uuidv4(),
        });
        return created;
      });
      res.status(201).json({ success: true, data: { createdCount: createdRooms.length, rooms: createdRooms } });
    } catch (err) {
      next(err);
    }
  }
);

roomRoutes.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateBody(updateRoomSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const actor = req.user!;
      const body = req.body;
      const updated = await store.runTransaction(async (repos) => {
        const existing = await repos.rooms.findById(String(req.params.id));
        if (!existing) throw new NotFoundError('Room not found');
        if (body.maxCapacity !== undefined && body.maxCapacity < existing.occupiedCapacity) {
          throw new ConflictError(
            `Cannot reduce capacity below current occupancy (${existing.occupiedCapacity})`
          );
        }
        const nextRoom = await repos.rooms.update(existing.id, body);
        // Generate missing A/B bed if capacity increased from 1 to 2
        if (body.maxCapacity !== undefined && body.maxCapacity > existing.maxCapacity) {
          const existingBeds = await repos.beds.listByRoom(existing.id, false);
          const existingLabels = new Set(existingBeds.map((b) => b.bedNumber));
          const now = new Date().toISOString();
          const newBeds: BedRecord[] = [];
          for (const label of ['A', 'B'].slice(0, Math.min(2, body.maxCapacity))) {
            if (!existingLabels.has(label)) {
              newBeds.push({
                id: uuidv4(),
                roomId: existing.id,
                bedNumber: label,
                occupancyStatus: BED_OCCUPANCY_STATUSES.AVAILABLE,
                version: 1,
                createdAt: now,
                updatedAt: now,
              });
            }
          }
          if (newBeds.length > 0) await repos.beds.createMany(newBeds);
        }
        await repos.hostels.recomputeTotals(existing.hostelId);
        await repos.auditLogs.append({
          userId: actor.id,
          userRole: actor.role,
          universityId: null,
          action: 'ROOM_UPDATED',
          entityType: 'room',
          entityId: existing.id,
          previousValue: existing,
          updatedValue: nextRoom,
          operationId: uuidv4(),
        });
        return nextRoom;
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

roomRoutes.delete('/:id', requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    await store.runTransaction(async (repos) => {
      const existing = await repos.rooms.findById(String(req.params.id));
      if (!existing) throw new NotFoundError('Room not found');
      const active = await repos.rooms.countActiveAllocations(existing.id);
      if (active > 0) {
        throw new ConflictError(`Cannot delete room with ${active} active allocation(s)`);
      }
      const now = new Date().toISOString();
      await repos.rooms.update(existing.id, { deletedAt: now, updatedAt: now });
      await repos.hostels.recomputeTotals(existing.hostelId);
    });
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// Beds
bedRoutes.use(authenticate);
bedRoutes.get('/', async (req, res, next) => {
  try {
    const roomId = typeof req.query.roomId === 'string' ? req.query.roomId : '';
    if (!roomId) throw new BadRequestError('roomId query parameter is required');
    const onlyAvailable = req.query.onlyAvailable === 'true';
    const repos = getPrimaryDataStore().getRepos();
    const list = await repos.beds.listByRoom(roomId, onlyAvailable);

    // Prevent cross-university PII leakage when supervisors inspect room beds
    if (req.user!.role === ROLES.SUPERVISOR) {
      const sanitized = await Promise.all(
        list.map(async (bed) => {
          if (!bed.occupantParticipantId) return bed;
          const p = await repos.participants.findById(bed.occupantParticipantId);
          if (p && p.universityId === req.user!.universityId) return bed;
          return {
            ...bed,
            occupantParticipantId: null,
            occupantName: null,
          };
        })
      );
      return res.json({ success: true, data: sanitized });
    }

    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

bedRoutes.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateBody(updateBedSchema),
  async (req, res, next) => {
    try {
      const store = getPrimaryDataStore();
      const updated = await store.runTransaction(async (repos) => {
        const existing = await repos.beds.findById(String(req.params.id));
        if (!existing) throw new NotFoundError('Bed not found');
        if (existing.occupancyStatus === BED_OCCUPANCY_STATUSES.OCCUPIED) {
          throw new ConflictError('Cannot manually alter status of an occupied bed');
        }
        return repos.beds.updateStatus(existing.id, req.body.occupancyStatus, new Date().toISOString());
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Allocations
allocationRoutes.use(authenticate);
allocationRoutes.get('/', async (req, res, next) => {
  try {
    const repos = getPrimaryDataStore().getRepos();
    const universityId = getEffectiveUniversityScope(
      req.user!,
      typeof req.query.universityId === 'string' ? req.query.universityId : undefined
    );
    const list = await repos.allocations.list({
      hostelId: typeof req.query.hostelId === 'string' ? req.query.hostelId : undefined,
      roomId: typeof req.query.roomId === 'string' ? req.query.roomId : undefined,
      universityId,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    });
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

allocationRoutes.post('/', validateBody(allocateAccommodationSchema), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const created = await store.runTransaction((repos) =>
      allocateAccommodationTx(repos, req.body, req.user!)
    );
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

allocationRoutes.post('/:participantId/release', requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    await store.runTransaction(async (repos) => {
      const active = await repos.allocations.findActiveByParticipant(String(req.params.participantId));
      if (!active) throw new NotFoundError('No active accommodation allocation found');
      await releaseAllocationInternal(
        repos,
        active,
        req.user!,
        typeof req.body?.reason === 'string' ? req.body.reason : 'Released by administrator'
      );
    });
    res.json({ success: true, data: { released: true } });
  } catch (err) {
    next(err);
  }
});

// Check-in & Check-out
checkInRoutes.use(authenticate);
checkInRoutes.post('/', validateBody(checkInSchema), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const stay = await store.runTransaction((repos) =>
      recordCheckInTx(repos, req.body, req.user!)
    );
    res.status(201).json({ success: true, data: stay });
  } catch (err) {
    next(err);
  }
});

checkOutRoutes.use(authenticate);
checkOutRoutes.post('/', validateBody(checkOutSchema), async (req, res, next) => {
  try {
    const store = getPrimaryDataStore();
    const stay = await store.runTransaction((repos) =>
      recordCheckOutTx(repos, req.body, req.user!)
    );
    res.status(201).json({ success: true, data: stay });
  } catch (err) {
    next(err);
  }
});
