import type Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import {
  type ArcheryCategoryCode,
  type PaginatedResponse,
  type ParticipantRecord,
  type UniversityRecord,
  type UserRecord,
} from '@aiu-pms/shared';
import type {
  IRepositories,
  InternalUserRecord,
  ParticipantFilterQuery,
} from '../interfaces.js';
import { NotFoundError } from '../../utils/errors.js';
import { boolFromDb, boolToDb } from './sqliteHelpers.js';

function mapUserRow(row: Record<string, unknown>): InternalUserRecord {
  return {
    id: String(row.id),
    firebaseUid: row.firebase_uid ? String(row.firebase_uid) : null,
    fullName: String(row.full_name),
    email: String(row.email),
    contactNumber: String(row.contact_number),
    role: row.role as InternalUserRecord['role'],
    universityId: row.university_id ? String(row.university_id) : null,
    universityName: row.university_name ? String(row.university_name) : null,
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    isActive: boolFromDb(row.is_active),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
    version: Number(row.version),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
  };
}

function toPublicUser(u: InternalUserRecord): UserRecord {
  const { passwordHash: _ignored, ...rest } = u;
  return rest;
}

function mapUniversityRow(row: Record<string, unknown>): UniversityRecord {
  return {
    id: String(row.id),
    code: String(row.code),
    fullName: String(row.full_name),
    normalizedName: String(row.normalized_name),
    shortName: String(row.short_name),
    state: String(row.state),
    city: String(row.city),
    officialEmail: String(row.official_email),
    contactNumber: String(row.contact_number),
    teamManagerName: String(row.team_manager_name),
    teamManagerContact: String(row.team_manager_contact),
    expectedParticipants: Number(row.expected_participants),
    registrationStatus: row.registration_status as UniversityRecord['registrationStatus'],
    isActive: boolFromDb(row.is_active),
    remarks: row.remarks ? String(row.remarks) : null,
    version: Number(row.version),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
    registeredCount: row.registered_count !== undefined ? Number(row.registered_count) : undefined,
  };
}

export function createSqliteCoreRepos(
  db: Database.Database,
  getAllRepos: () => IRepositories
): Pick<IRepositories, 'users' | 'universities' | 'categories' | 'participants'> {
  const userBaseSelect = `
    SELECT u.*, univ.full_name AS university_name
    FROM users u
    LEFT JOIN universities univ ON univ.id = u.university_id
  `;

  const users: IRepositories['users'] = {
    async findById(id) {
      const row = db
        .prepare(`${userBaseSelect} WHERE u.id = ? AND u.deleted_at IS NULL`)
        .get(id) as Record<string, unknown> | undefined;
      return row ? mapUserRow(row) : null;
    },
    async findByEmail(email) {
      const row = db
        .prepare(`${userBaseSelect} WHERE lower(u.email) = lower(?) AND u.deleted_at IS NULL`)
        .get(email) as Record<string, unknown> | undefined;
      return row ? mapUserRow(row) : null;
    },
    async findByFirebaseUid(uid) {
      const row = db
        .prepare(`${userBaseSelect} WHERE u.firebase_uid = ? AND u.deleted_at IS NULL`)
        .get(uid) as Record<string, unknown> | undefined;
      return row ? mapUserRow(row) : null;
    },
    async listSupervisors(universityId) {
      let sql = `${userBaseSelect} WHERE u.role = 'SUPERVISOR' AND u.deleted_at IS NULL`;
      const params: unknown[] = [];
      if (universityId) {
        sql += ' AND u.university_id = ?';
        params.push(universityId);
      }
      sql += ' ORDER BY u.created_at DESC';
      const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
      return rows.map((r) => toPublicUser(mapUserRow(r)));
    },
    async create(user) {
      db.prepare(
        `INSERT INTO users (
          id, firebase_uid, full_name, email, contact_number, role, university_id,
          password_hash, is_active, last_login_at, version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        user.id,
        user.firebaseUid,
        user.fullName,
        user.email.toLowerCase(),
        user.contactNumber,
        user.role,
        user.universityId,
        user.passwordHash,
        boolToDb(user.isActive),
        user.lastLoginAt,
        user.version,
        user.createdAt,
        user.updatedAt,
        user.deletedAt
      );
      const created = await users.findById(user.id);
      if (!created) throw new Error('Failed to load created user');
      return toPublicUser(created);
    },
    async update(id, patch) {
      const existing = await users.findById(id);
      if (!existing) throw new NotFoundError('User not found');
      const now = patch.updatedAt ?? new Date().toISOString();
      const next = { ...existing, ...patch, version: existing.version + 1, updatedAt: now };
      db.prepare(
        `UPDATE users SET
          firebase_uid = ?, full_name = ?, email = ?, contact_number = ?, role = ?,
          university_id = ?, password_hash = ?, is_active = ?, last_login_at = ?,
          version = ?, updated_at = ?, deleted_at = ?
        WHERE id = ?`
      ).run(
        next.firebaseUid,
        next.fullName,
        next.email.toLowerCase(),
        next.contactNumber,
        next.role,
        next.universityId,
        next.passwordHash,
        boolToDb(next.isActive),
        next.lastLoginAt,
        next.version,
        next.updatedAt,
        next.deletedAt,
        id
      );
      const updated = await users.findById(id);
      if (!updated) throw new NotFoundError('User not found after update');
      return toPublicUser(updated);
    },
    async touchLastLogin(id, timestamp) {
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(timestamp, id);
    },
  };

  const universities: IRepositories['universities'] = {
    async list(filters) {
      const where: string[] = ['u.deleted_at IS NULL'];
      const params: unknown[] = [];
      if (filters?.activeOnly) {
        where.push('u.is_active = 1');
      }
      if (filters?.state) {
        where.push('lower(u.state) = lower(?)');
        params.push(filters.state);
      }
      if (filters?.search) {
        where.push(
          '(lower(u.full_name) LIKE ? OR lower(u.short_name) LIKE ? OR lower(u.code) LIKE ? OR lower(u.city) LIKE ?)'
        );
        const q = `%${filters.search.toLowerCase()}%`;
        params.push(q, q, q, q);
      }
      const rows = db
        .prepare(
          `SELECT u.*,
            (SELECT COUNT(*) FROM participants p WHERE p.university_id = u.id AND p.deleted_at IS NULL) AS registered_count
          FROM universities u
          WHERE ${where.join(' AND ')}
          ORDER BY CASE WHEN u.code = 'OTHER' THEN 1 ELSE 0 END, u.full_name ASC`
        )
        .all(...params) as Record<string, unknown>[];
      return rows.map(mapUniversityRow);
    },
    async findById(id) {
      const row = db
        .prepare(
          `SELECT u.*,
            (SELECT COUNT(*) FROM participants p WHERE p.university_id = u.id AND p.deleted_at IS NULL) AS registered_count
          FROM universities u WHERE u.id = ? AND u.deleted_at IS NULL`
        )
        .get(id) as Record<string, unknown> | undefined;
      return row ? mapUniversityRow(row) : null;
    },
    async findByNormalizedName(normalizedName) {
      const row = db
        .prepare('SELECT * FROM universities WHERE normalized_name = ? AND deleted_at IS NULL')
        .get(normalizedName) as Record<string, unknown> | undefined;
      return row ? mapUniversityRow(row) : null;
    },
    async findByCode(code) {
      const row = db
        .prepare('SELECT * FROM universities WHERE upper(code) = upper(?) AND deleted_at IS NULL')
        .get(code) as Record<string, unknown> | undefined;
      return row ? mapUniversityRow(row) : null;
    },
    async create(univ) {
      db.prepare(
        `INSERT INTO universities (
          id, code, full_name, normalized_name, short_name, state, city, official_email,
          contact_number, team_manager_name, team_manager_contact, expected_participants,
          registration_status, is_active, remarks, version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        univ.id,
        univ.code,
        univ.fullName,
        univ.normalizedName,
        univ.shortName,
        univ.state,
        univ.city,
        univ.officialEmail,
        univ.contactNumber,
        univ.teamManagerName,
        univ.teamManagerContact,
        univ.expectedParticipants,
        univ.registrationStatus,
        boolToDb(univ.isActive),
        univ.remarks,
        univ.version,
        univ.createdAt,
        univ.updatedAt,
        univ.deletedAt
      );
      const created = await universities.findById(univ.id);
      if (!created) throw new Error('Failed to load created university');
      return created;
    },
    async update(id, patch) {
      const existing = await universities.findById(id);
      if (!existing) throw new NotFoundError('University not found');
      const next = {
        ...existing,
        ...patch,
        version: existing.version + 1,
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
      };
      db.prepare(
        `UPDATE universities SET
          code = ?, full_name = ?, normalized_name = ?, short_name = ?, state = ?, city = ?,
          official_email = ?, contact_number = ?, team_manager_name = ?, team_manager_contact = ?,
          expected_participants = ?, registration_status = ?, is_active = ?, remarks = ?,
          version = ?, updated_at = ?, deleted_at = ?
        WHERE id = ?`
      ).run(
        next.code,
        next.fullName,
        next.normalizedName,
        next.shortName,
        next.state,
        next.city,
        next.officialEmail,
        next.contactNumber,
        next.teamManagerName,
        next.teamManagerContact,
        next.expectedParticipants,
        next.registrationStatus,
        boolToDb(next.isActive),
        next.remarks,
        next.version,
        next.updatedAt,
        next.deletedAt,
        id
      );
      const updated = await universities.findById(id);
      if (!updated) throw new NotFoundError('University not found after update');
      return updated;
    },
  };

  const categories: IRepositories['categories'] = {
    async list() {
      const rows = db
        .prepare('SELECT * FROM sports_categories WHERE is_active = 1 ORDER BY code ASC')
        .all() as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        code: r.code as ArcheryCategoryCode,
        name: String(r.name),
        isActive: boolFromDb(r.is_active),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    },
    async findByCodes(codes) {
      if (codes.length === 0) return [];
      const placeholders = codes.map(() => '?').join(',');
      const rows = db
        .prepare(`SELECT * FROM sports_categories WHERE code IN (${placeholders})`)
        .all(...codes) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        code: r.code as ArcheryCategoryCode,
        name: String(r.name),
        isActive: boolFromDb(r.is_active),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    },
  };

  async function hydrateParticipants(rows: Record<string, unknown>[]): Promise<ParticipantRecord[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => String(r.id));
    const placeholders = ids.map(() => '?').join(',');

    // Load categories in one query
    const catRows = db
      .prepare(
        `SELECT pc.participant_id, sc.code
        FROM participant_categories pc
        JOIN sports_categories sc ON sc.id = pc.category_id
        WHERE pc.participant_id IN (${placeholders})`
      )
      .all(...ids) as Array<{ participant_id: string; code: ArcheryCategoryCode }>;
    const catMap = new Map<string, ArcheryCategoryCode[]>();
    for (const cr of catRows) {
      const arr = catMap.get(cr.participant_id) ?? [];
      arr.push(cr.code);
      catMap.set(cr.participant_id, arr);
    }

    // Load active allocations in one query
    const allocRows = db
      .prepare(
        `SELECT aa.*, h.name AS hostel_name, r.room_number, b.bed_number
        FROM accommodation_allocations aa
        JOIN hostels h ON h.id = aa.hostel_id
        JOIN rooms r ON r.id = aa.room_id
        LEFT JOIN beds b ON b.id = aa.bed_id
        WHERE aa.participant_id IN (${placeholders})
          AND aa.allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION')`
      )
      .all(...ids) as Record<string, unknown>[];
    const allocMap = new Map<string, ParticipantRecord['allocation']>();
    for (const ar of allocRows) {
      allocMap.set(String(ar.participant_id), {
        id: String(ar.id),
        participantId: String(ar.participant_id),
        hostelId: String(ar.hostel_id),
        roomId: String(ar.room_id),
        bedId: ar.bed_id ? String(ar.bed_id) : null,
        allocationStatus: ar.allocation_status as NonNullable<ParticipantRecord['allocation']>['allocationStatus'],
        expectedArrivalDate: ar.expected_arrival_date ? String(ar.expected_arrival_date) : null,
        expectedDepartureDate: ar.expected_departure_date ? String(ar.expected_departure_date) : null,
        remarks: ar.remarks ? String(ar.remarks) : null,
        allocatedBy: String(ar.allocated_by),
        version: Number(ar.version),
        createdAt: String(ar.created_at),
        updatedAt: String(ar.updated_at),
        hostelName: String(ar.hostel_name),
        roomNumber: String(ar.room_number),
        bedNumber: ar.bed_number ? String(ar.bed_number) : null,
      });
    }

    // Load stay records in one query
    const stayRows = db
      .prepare(`SELECT * FROM stay_records WHERE participant_id IN (${placeholders})`)
      .all(...ids) as Record<string, unknown>[];
    const stayMap = new Map<string, NonNullable<ParticipantRecord['stay']>>();
    for (const sr of stayRows) {
      stayMap.set(String(sr.participant_id), {
        id: String(sr.id),
        participantId: String(sr.participant_id),
        allocationId: sr.allocation_id ? String(sr.allocation_id) : null,
        checkInAt: sr.check_in_at ? String(sr.check_in_at) : null,
        checkInRecordedAt: sr.check_in_recorded_at ? String(sr.check_in_recorded_at) : null,
        checkInBy: sr.check_in_by ? String(sr.check_in_by) : null,
        checkInRemarks: sr.check_in_remarks ? String(sr.check_in_remarks) : null,
        checkOutAt: sr.check_out_at ? String(sr.check_out_at) : null,
        checkOutRecordedAt: sr.check_out_recorded_at ? String(sr.check_out_recorded_at) : null,
        checkOutBy: sr.check_out_by ? String(sr.check_out_by) : null,
        checkOutRemarks: sr.check_out_remarks ? String(sr.check_out_remarks) : null,
        status: sr.status as NonNullable<ParticipantRecord['stay']>['status'],
        exceptionReason: sr.exception_reason ? String(sr.exception_reason) : null,
        exceptionApprovedBy: sr.exception_approved_by ? String(sr.exception_approved_by) : null,
        version: Number(sr.version),
        createdAt: String(sr.created_at),
        updatedAt: String(sr.updated_at),
      });
    }

    const materialSummaries = await getAllRepos().materials.getParticipantMaterialSummaries(ids);

    return rows.map((r) => {
      const id = String(r.id);
      return {
        id,
        participantCode: String(r.participant_code),
        universityId: String(r.university_id),
        universityName: r.university_name ? String(r.university_name) : undefined,
        universityShortName: r.university_short_name ? String(r.university_short_name) : undefined,
        fullName: String(r.full_name),
        gender: r.gender as ParticipantRecord['gender'],
        contactNumber: String(r.contact_number),
        emergencyContactNumber: String(r.emergency_contact_number),
        email: r.email ? String(r.email) : null,
        participantType: r.participant_type as ParticipantRecord['participantType'],
        remarks: r.remarks ? String(r.remarks) : null,
        categories: catMap.get(id) ?? [],
        registeredBy: String(r.registered_by),
        registeredByName: r.registered_by_name ? String(r.registered_by_name) : undefined,
        registeredByRole: r.registered_by_role as ParticipantRecord['registeredByRole'],
        lastModifiedBy: String(r.last_modified_by),
        verificationStatus: r.verification_status as ParticipantRecord['verificationStatus'],
        isLocked: boolFromDb(r.is_locked),
        syncStatus: r.sync_status as ParticipantRecord['syncStatus'],
        version: Number(r.version),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        deletedAt: r.deleted_at ? String(r.deleted_at) : null,
        allocation: allocMap.get(id) ?? null,
        stay: stayMap.get(id) ?? null,
        materialSummary: materialSummaries.get(id),
      };
    });
  }

  const participants: IRepositories['participants'] = {
    async list(filters: ParticipantFilterQuery): Promise<PaginatedResponse<ParticipantRecord>> {
      const page = Math.max(1, filters.page ?? 1);
      const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 25));

      const where: string[] = [];
      const params: unknown[] = [];

      if (!filters.includeDeleted) {
        where.push('p.deleted_at IS NULL');
      }
      if (filters.universityId) {
        where.push('p.university_id = ?');
        params.push(filters.universityId);
      }
      if (filters.gender) {
        where.push('p.gender = ?');
        params.push(filters.gender);
      }
      if (filters.participantType) {
        where.push('p.participant_type = ?');
        params.push(filters.participantType);
      }
      if (filters.verificationStatus) {
        where.push('p.verification_status = ?');
        params.push(filters.verificationStatus);
      }
      if (filters.category) {
        where.push(
          `EXISTS (SELECT 1 FROM participant_categories pc JOIN sports_categories sc ON sc.id = pc.category_id WHERE pc.participant_id = p.id AND sc.code = ?)`
        );
        params.push(filters.category);
      }
      if (filters.hostelId) {
        where.push(
          `EXISTS (SELECT 1 FROM accommodation_allocations aa WHERE aa.participant_id = p.id AND aa.hostel_id = ? AND aa.allocation_status IN ('ALLOCATED','PENDING_CONFIRMATION'))`
        );
        params.push(filters.hostelId);
      }
      if (filters.roomId) {
        where.push(
          `EXISTS (SELECT 1 FROM accommodation_allocations aa WHERE aa.participant_id = p.id AND aa.room_id = ? AND aa.allocation_status IN ('ALLOCATED','PENDING_CONFIRMATION'))`
        );
        params.push(filters.roomId);
      }
      if (filters.stayStatus) {
        if (filters.stayStatus === 'NOT_CHECKED_IN') {
          where.push(
            `(NOT EXISTS (SELECT 1 FROM stay_records sr WHERE sr.participant_id = p.id) OR EXISTS (SELECT 1 FROM stay_records sr WHERE sr.participant_id = p.id AND sr.status = 'NOT_CHECKED_IN'))`
          );
        } else {
          where.push(
            `EXISTS (SELECT 1 FROM stay_records sr WHERE sr.participant_id = p.id AND sr.status = ?)`
          );
          params.push(filters.stayStatus);
        }
      }
      if (filters.search) {
        const q = `%${filters.search.toLowerCase()}%`;
        where.push(
          `(lower(p.full_name) LIKE ? OR lower(p.participant_code) LIKE ? OR lower(p.contact_number) LIKE ? OR lower(u.full_name) LIKE ? OR lower(u.short_name) LIKE ?)`
        );
        params.push(q, q, q, q, q);
      }

      const sortColumnMap: Record<string, string> = {
        createdAt: 'p.created_at',
        fullName: 'p.full_name',
        participantCode: 'p.participant_code',
        universityName: 'u.full_name',
        participantType: 'p.participant_type',
        verificationStatus: 'p.verification_status',
      };
      const sortCol = sortColumnMap[filters.sortBy ?? 'createdAt'] ?? 'p.created_at';
      const sortDir = filters.sortDir === 'asc' ? 'ASC' : 'DESC';

      const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const baseJoin = `
        FROM participants p
        JOIN universities u ON u.id = p.university_id
        LEFT JOIN users reg ON reg.id = p.registered_by
      `;

      // Material status filter requires post-check if present, or handle cleanly via SQL / filter
      if (filters.materialStatus) {
        const allRows = db
          .prepare(
            `SELECT p.*, u.full_name AS university_name, u.short_name AS university_short_name, reg.full_name AS registered_by_name
            ${baseJoin} ${whereClause} ORDER BY ${sortCol} ${sortDir}`
          )
          .all(...params) as Record<string, unknown>[];
        const hydrated = await hydrateParticipants(allRows);
        const filtered = hydrated.filter(
          (item) => item.materialSummary?.overallStatus === filters.materialStatus
        );
        const total = filtered.length;
        const start = (page - 1) * pageSize;
        return {
          items: filtered.slice(start, start + pageSize),
          total,
          page,
          pageSize,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        };
      }

      const countRow = db
        .prepare(`SELECT COUNT(*) AS cnt ${baseJoin} ${whereClause}`)
        .get(...params) as { cnt: number };
      const total = countRow.cnt;
      const offset = (page - 1) * pageSize;

      const rows = db
        .prepare(
          `SELECT p.*, u.full_name AS university_name, u.short_name AS university_short_name, reg.full_name AS registered_by_name
          ${baseJoin} ${whereClause}
          ORDER BY ${sortCol} ${sortDir}
          LIMIT ? OFFSET ?`
        )
        .all(...params, pageSize, offset) as Record<string, unknown>[];

      return {
        items: await hydrateParticipants(rows),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    },

    async findById(id) {
      const row = db
        .prepare(
          `SELECT p.*, u.full_name AS university_name, u.short_name AS university_short_name, reg.full_name AS registered_by_name
          FROM participants p
          JOIN universities u ON u.id = p.university_id
          LEFT JOIN users reg ON reg.id = p.registered_by
          WHERE p.id = ? AND p.deleted_at IS NULL`
        )
        .get(id) as Record<string, unknown> | undefined;
      if (!row) return null;
      const [hydrated] = await hydrateParticipants([row]);
      return hydrated ?? null;
    },

    async findByCode(code) {
      const row = db
        .prepare(
          `SELECT p.*, u.full_name AS university_name, u.short_name AS university_short_name, reg.full_name AS registered_by_name
          FROM participants p
          JOIN universities u ON u.id = p.university_id
          LEFT JOIN users reg ON reg.id = p.registered_by
          WHERE upper(p.participant_code) = upper(?) AND p.deleted_at IS NULL`
        )
        .get(code) as Record<string, unknown> | undefined;
      if (!row) return null;
      const [hydrated] = await hydrateParticipants([row]);
      return hydrated ?? null;
    },

    async findPotentialDuplicate({ universityId, fullName, contactNumber }) {
      const row = db
        .prepare(
          `SELECT p.*, u.full_name AS university_name, u.short_name AS university_short_name, reg.full_name AS registered_by_name
          FROM participants p
          JOIN universities u ON u.id = p.university_id
          LEFT JOIN users reg ON reg.id = p.registered_by
          WHERE p.university_id = ?
            AND lower(trim(p.full_name)) = lower(trim(?))
            AND p.contact_number = ?
            AND p.deleted_at IS NULL
          LIMIT 1`
        )
        .get(universityId, fullName, contactNumber) as Record<string, unknown> | undefined;
      if (!row) return null;
      const [hydrated] = await hydrateParticipants([row]);
      return hydrated ?? null;
    },

    async create(participant, catCodes) {
      db.prepare(
        `INSERT INTO participants (
          id, participant_code, university_id, full_name, gender, contact_number,
          emergency_contact_number, email, participant_type, remarks, registered_by,
          registered_by_role, last_modified_by, verification_status, is_locked, sync_status,
          version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        participant.id,
        participant.participantCode,
        participant.universityId,
        participant.fullName,
        participant.gender,
        participant.contactNumber,
        participant.emergencyContactNumber,
        participant.email,
        participant.participantType,
        participant.remarks,
        participant.registeredBy,
        participant.registeredByRole,
        participant.lastModifiedBy,
        participant.verificationStatus,
        boolToDb(participant.isLocked),
        participant.syncStatus,
        participant.version,
        participant.createdAt,
        participant.updatedAt,
        participant.deletedAt
      );

      if (catCodes.length > 0) {
        const cats = await categories.findByCodes(catCodes);
        const ins = db.prepare(
          'INSERT INTO participant_categories (id, participant_id, category_id, created_at) VALUES (?, ?, ?, ?)'
        );
        for (const cat of cats) {
          ins.run(uuidv4(), participant.id, cat.id, participant.createdAt);
        }
      }

      const created = await participants.findById(participant.id);
      if (!created) throw new Error('Failed to load created participant');
      return created;
    },

    async update(id, patch, catCodes) {
      const existing = await participants.findById(id);
      if (!existing) throw new NotFoundError('Participant not found');
      const now = patch.updatedAt ?? new Date().toISOString();
      const next = {
        ...existing,
        ...patch,
        version: existing.version + 1,
        updatedAt: now,
      };
      db.prepare(
        `UPDATE participants SET
          university_id = ?, full_name = ?, gender = ?, contact_number = ?,
          emergency_contact_number = ?, email = ?, participant_type = ?, remarks = ?,
          last_modified_by = ?, verification_status = ?, is_locked = ?, sync_status = ?,
          version = ?, updated_at = ?, deleted_at = ?
        WHERE id = ?`
      ).run(
        next.universityId,
        next.fullName,
        next.gender,
        next.contactNumber,
        next.emergencyContactNumber,
        next.email,
        next.participantType,
        next.remarks,
        next.lastModifiedBy,
        next.verificationStatus,
        boolToDb(next.isLocked),
        next.syncStatus,
        next.version,
        next.updatedAt,
        next.deletedAt,
        id
      );

      if (catCodes !== undefined) {
        db.prepare('DELETE FROM participant_categories WHERE participant_id = ?').run(id);
        if (catCodes.length > 0) {
          const cats = await categories.findByCodes(catCodes);
          const ins = db.prepare(
            'INSERT INTO participant_categories (id, participant_id, category_id, created_at) VALUES (?, ?, ?, ?)'
          );
          for (const cat of cats) {
            ins.run(uuidv4(), id, cat.id, now);
          }
        }
      }

      const updated = await participants.findById(id);
      if (!updated) throw new NotFoundError('Participant not found after update');
      return updated;
    },

    async softDelete(id, deletedBy, now) {
      const existing = await participants.findById(id);
      if (!existing) throw new NotFoundError('Participant not found');
      db.prepare(
        'UPDATE participants SET deleted_at = ?, updated_at = ?, last_modified_by = ?, version = version + 1 WHERE id = ?'
      ).run(now, now, deletedBy, id);
    },
  };

  return { users, universities, categories, participants };
}
