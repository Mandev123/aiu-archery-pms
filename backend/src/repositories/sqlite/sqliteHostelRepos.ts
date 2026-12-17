import type Database from 'better-sqlite3';
import type {
  AccommodationAllocationView,
  BedRecord,
  HostelRecord,
  RoomRecord,
  StayRecord,
} from '@aiu-pms/shared';
import type { IRepositories } from '../interfaces.js';
import { NotFoundError } from '../../utils/errors.js';
import { boolFromDb, boolToDb } from './sqliteHelpers.js';

function mapHostelRow(r: Record<string, unknown>): HostelRecord {
  const totalCapacity = Number(r.total_capacity);
  const occupiedBeds = Number(r.occupied_beds ?? 0);
  return {
    id: String(r.id),
    name: String(r.name),
    hostelType: r.hostel_type as HostelRecord['hostelType'],
    totalRooms: Number(r.total_rooms),
    totalCapacity,
    occupiedBeds,
    availableBeds: Math.max(0, totalCapacity - occupiedBeds),
    supervisorName: String(r.supervisor_name),
    supervisorContact: String(r.supervisor_contact),
    isActive: boolFromDb(r.is_active),
    remarks: r.remarks ? String(r.remarks) : null,
    version: Number(r.version),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
  };
}

function mapRoomRow(r: Record<string, unknown>): RoomRecord {
  return {
    id: String(r.id),
    hostelId: String(r.hostel_id),
    hostelName: r.hostel_name ? String(r.hostel_name) : undefined,
    roomNumber: String(r.room_number),
    floor: r.floor ? String(r.floor) : null,
    maxCapacity: Number(r.max_capacity),
    occupiedCapacity: Number(r.occupied_capacity),
    availabilityStatus: r.availability_status as RoomRecord['availabilityStatus'],
    remarks: r.remarks ? String(r.remarks) : null,
    version: Number(r.version),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
  };
}

function mapBedRow(r: Record<string, unknown>): BedRecord {
  return {
    id: String(r.id),
    roomId: String(r.room_id),
    roomNumber: r.room_number ? String(r.room_number) : undefined,
    hostelId: r.hostel_id ? String(r.hostel_id) : undefined,
    hostelName: r.hostel_name ? String(r.hostel_name) : undefined,
    bedNumber: String(r.bed_number),
    occupancyStatus: r.occupancy_status as BedRecord['occupancyStatus'],
    occupantParticipantId: r.occupant_participant_id ? String(r.occupant_participant_id) : null,
    occupantName: r.occupant_name ? String(r.occupant_name) : null,
    version: Number(r.version),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapAllocationView(r: Record<string, unknown>): AccommodationAllocationView {
  return {
    id: String(r.id),
    participantId: String(r.participant_id),
    hostelId: String(r.hostel_id),
    roomId: String(r.room_id),
    bedId: r.bed_id ? String(r.bed_id) : null,
    allocationStatus: r.allocation_status as AccommodationAllocationView['allocationStatus'],
    expectedArrivalDate: r.expected_arrival_date ? String(r.expected_arrival_date) : null,
    expectedDepartureDate: r.expected_departure_date ? String(r.expected_departure_date) : null,
    remarks: r.remarks ? String(r.remarks) : null,
    allocatedBy: String(r.allocated_by),
    version: Number(r.version),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    hostelName: String(r.hostel_name),
    roomNumber: String(r.room_number),
    bedNumber: r.bed_number ? String(r.bed_number) : null,
  };
}

function mapStayRow(r: Record<string, unknown>): StayRecord {
  return {
    id: String(r.id),
    participantId: String(r.participant_id),
    allocationId: r.allocation_id ? String(r.allocation_id) : null,
    checkInAt: r.check_in_at ? String(r.check_in_at) : null,
    checkInRecordedAt: r.check_in_recorded_at ? String(r.check_in_recorded_at) : null,
    checkInBy: r.check_in_by ? String(r.check_in_by) : null,
    checkInRemarks: r.check_in_remarks ? String(r.check_in_remarks) : null,
    checkOutAt: r.check_out_at ? String(r.check_out_at) : null,
    checkOutRecordedAt: r.check_out_recorded_at ? String(r.check_out_recorded_at) : null,
    checkOutBy: r.check_out_by ? String(r.check_out_by) : null,
    checkOutRemarks: r.check_out_remarks ? String(r.check_out_remarks) : null,
    status: r.status as StayRecord['status'],
    exceptionReason: r.exception_reason ? String(r.exception_reason) : null,
    exceptionApprovedBy: r.exception_approved_by ? String(r.exception_approved_by) : null,
    version: Number(r.version),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function createSqliteHostelRepos(
  db: Database.Database
): Pick<IRepositories, 'hostels' | 'rooms' | 'beds' | 'allocations' | 'stays'> {
  const hostels: IRepositories['hostels'] = {
    async list(includeInactive = false) {
      const where = includeInactive
        ? 'h.deleted_at IS NULL'
        : 'h.deleted_at IS NULL AND h.is_active = 1';
      const rows = db
        .prepare(
          `SELECT h.*,
            COALESCE((SELECT SUM(r.occupied_capacity) FROM rooms r WHERE r.hostel_id = h.id AND r.deleted_at IS NULL), 0) AS occupied_beds
          FROM hostels h
          WHERE ${where}
          ORDER BY h.name ASC`
        )
        .all() as Record<string, unknown>[];
      return rows.map(mapHostelRow);
    },
    async findById(id) {
      const row = db
        .prepare(
          `SELECT h.*,
            COALESCE((SELECT SUM(r.occupied_capacity) FROM rooms r WHERE r.hostel_id = h.id AND r.deleted_at IS NULL), 0) AS occupied_beds
          FROM hostels h WHERE h.id = ? AND h.deleted_at IS NULL`
        )
        .get(id) as Record<string, unknown> | undefined;
      return row ? mapHostelRow(row) : null;
    },
    async findByName(name) {
      const row = db
        .prepare('SELECT * FROM hostels WHERE lower(name) = lower(?) AND deleted_at IS NULL')
        .get(name) as Record<string, unknown> | undefined;
      return row ? mapHostelRow(row) : null;
    },
    async create(hostel) {
      db.prepare(
        `INSERT INTO hostels (
          id, name, hostel_type, total_rooms, total_capacity, supervisor_name,
          supervisor_contact, is_active, remarks, version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        hostel.id,
        hostel.name,
        hostel.hostelType,
        hostel.totalRooms,
        hostel.totalCapacity,
        hostel.supervisorName,
        hostel.supervisorContact,
        boolToDb(hostel.isActive),
        hostel.remarks,
        hostel.version,
        hostel.createdAt,
        hostel.updatedAt,
        hostel.deletedAt
      );
      const created = await hostels.findById(hostel.id);
      if (!created) throw new Error('Failed to load created hostel');
      return created;
    },
    async update(id, patch) {
      const existing = await hostels.findById(id);
      if (!existing) throw new NotFoundError('Hostel not found');
      const next = {
        ...existing,
        ...patch,
        version: existing.version + 1,
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
      };
      db.prepare(
        `UPDATE hostels SET
          name = ?, hostel_type = ?, total_rooms = ?, total_capacity = ?,
          supervisor_name = ?, supervisor_contact = ?, is_active = ?, remarks = ?,
          version = ?, updated_at = ?, deleted_at = ?
        WHERE id = ?`
      ).run(
        next.name,
        next.hostelType,
        next.totalRooms,
        next.totalCapacity,
        next.supervisorName,
        next.supervisorContact,
        boolToDb(next.isActive),
        next.remarks,
        next.version,
        next.updatedAt,
        next.deletedAt,
        id
      );
      const updated = await hostels.findById(id);
      if (!updated) throw new NotFoundError('Hostel not found after update');
      return updated;
    },
    async countActiveAllocations(hostelId) {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM accommodation_allocations
          WHERE hostel_id = ? AND allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION')`
        )
        .get(hostelId) as { cnt: number };
      return row.cnt;
    },
    async recomputeTotals(hostelId) {
      const agg = db
        .prepare(
          `SELECT COUNT(*) AS total_rooms, COALESCE(SUM(max_capacity), 0) AS total_capacity
          FROM rooms WHERE hostel_id = ? AND deleted_at IS NULL`
        )
        .get(hostelId) as { total_rooms: number; total_capacity: number };
      db.prepare(
        'UPDATE hostels SET total_rooms = ?, total_capacity = ?, updated_at = ? WHERE id = ?'
      ).run(agg.total_rooms, agg.total_capacity, new Date().toISOString(), hostelId);
    },
  };

  const rooms: IRepositories['rooms'] = {
    async list(hostelId, onlyAvailable = false) {
      const where: string[] = ['r.deleted_at IS NULL'];
      const params: unknown[] = [];
      if (hostelId) {
        where.push('r.hostel_id = ?');
        params.push(hostelId);
      }
      if (onlyAvailable) {
        where.push("r.availability_status = 'AVAILABLE' AND r.occupied_capacity < r.max_capacity");
      }
      const rows = db
        .prepare(
          `SELECT r.*, h.name AS hostel_name
          FROM rooms r
          JOIN hostels h ON h.id = r.hostel_id
          WHERE ${where.join(' AND ')}
          ORDER BY h.name ASC, r.room_number ASC`
        )
        .all(...params) as Record<string, unknown>[];
      return rows.map(mapRoomRow);
    },
    async findById(id) {
      const row = db
        .prepare(
          `SELECT r.*, h.name AS hostel_name
          FROM rooms r JOIN hostels h ON h.id = r.hostel_id
          WHERE r.id = ? AND r.deleted_at IS NULL`
        )
        .get(id) as Record<string, unknown> | undefined;
      return row ? mapRoomRow(row) : null;
    },
    async findByHostelAndNumber(hostelId, roomNumber) {
      const row = db
        .prepare(
          `SELECT r.*, h.name AS hostel_name
          FROM rooms r JOIN hostels h ON h.id = r.hostel_id
          WHERE r.hostel_id = ? AND lower(r.room_number) = lower(?) AND r.deleted_at IS NULL`
        )
        .get(hostelId, roomNumber) as Record<string, unknown> | undefined;
      return row ? mapRoomRow(row) : null;
    },
    async create(room) {
      db.prepare(
        `INSERT INTO rooms (
          id, hostel_id, room_number, floor, max_capacity, occupied_capacity,
          availability_status, remarks, version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        room.id,
        room.hostelId,
        room.roomNumber,
        room.floor,
        room.maxCapacity,
        room.occupiedCapacity,
        room.availabilityStatus,
        room.remarks,
        room.version,
        room.createdAt,
        room.updatedAt,
        room.deletedAt
      );
      const created = await rooms.findById(room.id);
      if (!created) throw new Error('Failed to load created room');
      return created;
    },
    async update(id, patch) {
      const existing = await rooms.findById(id);
      if (!existing) throw new NotFoundError('Room not found');
      const next = {
        ...existing,
        ...patch,
        version: existing.version + 1,
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
      };
      db.prepare(
        `UPDATE rooms SET
          room_number = ?, floor = ?, max_capacity = ?, occupied_capacity = ?,
          availability_status = ?, remarks = ?, version = ?, updated_at = ?, deleted_at = ?
        WHERE id = ?`
      ).run(
        next.roomNumber,
        next.floor,
        next.maxCapacity,
        next.occupiedCapacity,
        next.availabilityStatus,
        next.remarks,
        next.version,
        next.updatedAt,
        next.deletedAt,
        id
      );
      const updated = await rooms.findById(id);
      if (!updated) throw new NotFoundError('Room not found after update');
      return updated;
    },
    async countActiveAllocations(roomId) {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM accommodation_allocations
          WHERE room_id = ? AND allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION')`
        )
        .get(roomId) as { cnt: number };
      return row.cnt;
    },
  };

  const beds: IRepositories['beds'] = {
    async listByRoom(roomId, onlyAvailable = false) {
      const where = onlyAvailable
        ? "b.room_id = ? AND b.occupancy_status = 'AVAILABLE'"
        : 'b.room_id = ?';
      const rows = db
        .prepare(
          `SELECT b.*, r.room_number, r.hostel_id, h.name AS hostel_name,
            aa.participant_id AS occupant_participant_id, p.full_name AS occupant_name
          FROM beds b
          JOIN rooms r ON r.id = b.room_id
          JOIN hostels h ON h.id = r.hostel_id
          LEFT JOIN accommodation_allocations aa
            ON aa.bed_id = b.id AND aa.allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION')
          LEFT JOIN participants p ON p.id = aa.participant_id
          WHERE ${where}
          ORDER BY b.bed_number ASC`
        )
        .all(roomId) as Record<string, unknown>[];
      return rows.map(mapBedRow);
    },
    async findById(id) {
      const row = db
        .prepare(
          `SELECT b.*, r.room_number, r.hostel_id, h.name AS hostel_name,
            aa.participant_id AS occupant_participant_id, p.full_name AS occupant_name
          FROM beds b
          JOIN rooms r ON r.id = b.room_id
          JOIN hostels h ON h.id = r.hostel_id
          LEFT JOIN accommodation_allocations aa
            ON aa.bed_id = b.id AND aa.allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION')
          LEFT JOIN participants p ON p.id = aa.participant_id
          WHERE b.id = ?`
        )
        .get(id) as Record<string, unknown> | undefined;
      return row ? mapBedRow(row) : null;
    },
    async createMany(items) {
      const stmt = db.prepare(
        `INSERT INTO beds (id, room_id, bed_number, occupancy_status, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const b of items) {
        stmt.run(b.id, b.roomId, b.bedNumber, b.occupancyStatus, b.version, b.createdAt, b.updatedAt);
      }
    },
    async updateStatus(id, status, now) {
      db.prepare(
        'UPDATE beds SET occupancy_status = ?, version = version + 1, updated_at = ? WHERE id = ?'
      ).run(status, now, id);
      const updated = await beds.findById(id);
      if (!updated) throw new NotFoundError('Bed not found');
      return updated;
    },
  };

  const allocations: IRepositories['allocations'] = {
    async list(filters) {
      const where: string[] = ['1=1'];
      const params: unknown[] = [];
      if (filters?.hostelId) {
        where.push('aa.hostel_id = ?');
        params.push(filters.hostelId);
      }
      if (filters?.roomId) {
        where.push('aa.room_id = ?');
        params.push(filters.roomId);
      }
      if (filters?.universityId) {
        where.push('p.university_id = ?');
        params.push(filters.universityId);
      }
      if (filters?.status) {
        where.push('aa.allocation_status = ?');
        params.push(filters.status);
      }
      const rows = db
        .prepare(
          `SELECT aa.*, h.name AS hostel_name, r.room_number, b.bed_number,
            p.full_name AS participant_name, p.participant_code, u.full_name AS university_name
          FROM accommodation_allocations aa
          JOIN hostels h ON h.id = aa.hostel_id
          JOIN rooms r ON r.id = aa.room_id
          LEFT JOIN beds b ON b.id = aa.bed_id
          JOIN participants p ON p.id = aa.participant_id
          JOIN universities u ON u.id = p.university_id
          WHERE ${where.join(' AND ')}
          ORDER BY aa.created_at DESC`
        )
        .all(...params) as Record<string, unknown>[];
      return rows.map((r) => ({
        ...mapAllocationView(r),
        participantName: String(r.participant_name),
        participantCode: String(r.participant_code),
        universityName: String(r.university_name),
      }));
    },
    async findActiveByParticipant(participantId) {
      const row = db
        .prepare(
          `SELECT aa.*, h.name AS hostel_name, r.room_number, b.bed_number
          FROM accommodation_allocations aa
          JOIN hostels h ON h.id = aa.hostel_id
          JOIN rooms r ON r.id = aa.room_id
          LEFT JOIN beds b ON b.id = aa.bed_id
          WHERE aa.participant_id = ? AND aa.allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION')
          LIMIT 1`
        )
        .get(participantId) as Record<string, unknown> | undefined;
      return row ? mapAllocationView(row) : null;
    },
    async findActiveByBed(bedId) {
      const row = db
        .prepare(
          `SELECT * FROM accommodation_allocations
          WHERE bed_id = ? AND allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION')
          LIMIT 1`
        )
        .get(bedId) as Record<string, unknown> | undefined;
      if (!row) return null;
      return {
        id: String(row.id),
        participantId: String(row.participant_id),
        hostelId: String(row.hostel_id),
        roomId: String(row.room_id),
        bedId: row.bed_id ? String(row.bed_id) : null,
        allocationStatus: row.allocation_status as AccommodationAllocationView['allocationStatus'],
        expectedArrivalDate: row.expected_arrival_date ? String(row.expected_arrival_date) : null,
        expectedDepartureDate: row.expected_departure_date ? String(row.expected_departure_date) : null,
        remarks: row.remarks ? String(row.remarks) : null,
        allocatedBy: String(row.allocated_by),
        version: Number(row.version),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
      };
    },
    async create(allocation) {
      db.prepare(
        `INSERT INTO accommodation_allocations (
          id, participant_id, hostel_id, room_id, bed_id, allocation_status,
          expected_arrival_date, expected_departure_date, remarks, allocated_by,
          version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        allocation.id,
        allocation.participantId,
        allocation.hostelId,
        allocation.roomId,
        allocation.bedId,
        allocation.allocationStatus,
        allocation.expectedArrivalDate,
        allocation.expectedDepartureDate,
        allocation.remarks,
        allocation.allocatedBy,
        allocation.version,
        allocation.createdAt,
        allocation.updatedAt
      );
      const view = await allocations.findActiveByParticipant(allocation.participantId);
      if (!view) throw new Error('Failed to load created allocation');
      return view;
    },
    async updateStatus(id, status, now) {
      db.prepare(
        'UPDATE accommodation_allocations SET allocation_status = ?, version = version + 1, updated_at = ? WHERE id = ?'
      ).run(status, now, id);
    },
  };

  const stays: IRepositories['stays'] = {
    async findByParticipant(participantId) {
      const row = db
        .prepare('SELECT * FROM stay_records WHERE participant_id = ?')
        .get(participantId) as Record<string, unknown> | undefined;
      return row ? mapStayRow(row) : null;
    },
    async upsert(stay) {
      const existing = await stays.findByParticipant(stay.participantId);
      if (!existing) {
        db.prepare(
          `INSERT INTO stay_records (
            id, participant_id, allocation_id, check_in_at, check_in_recorded_at, check_in_by,
            check_in_remarks, check_out_at, check_out_recorded_at, check_out_by, check_out_remarks,
            status, exception_reason, exception_approved_by, version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          stay.id,
          stay.participantId,
          stay.allocationId,
          stay.checkInAt,
          stay.checkInRecordedAt,
          stay.checkInBy,
          stay.checkInRemarks,
          stay.checkOutAt,
          stay.checkOutRecordedAt,
          stay.checkOutBy,
          stay.checkOutRemarks,
          stay.status,
          stay.exceptionReason,
          stay.exceptionApprovedBy,
          stay.version,
          stay.createdAt,
          stay.updatedAt
        );
      } else {
        db.prepare(
          `UPDATE stay_records SET
            allocation_id = ?, check_in_at = ?, check_in_recorded_at = ?, check_in_by = ?,
            check_in_remarks = ?, check_out_at = ?, check_out_recorded_at = ?, check_out_by = ?,
            check_out_remarks = ?, status = ?, exception_reason = ?, exception_approved_by = ?,
            version = ?, updated_at = ?
          WHERE participant_id = ?`
        ).run(
          stay.allocationId,
          stay.checkInAt,
          stay.checkInRecordedAt,
          stay.checkInBy,
          stay.checkInRemarks,
          stay.checkOutAt,
          stay.checkOutRecordedAt,
          stay.checkOutBy,
          stay.checkOutRemarks,
          stay.status,
          stay.exceptionReason,
          stay.exceptionApprovedBy,
          existing.version + 1,
          stay.updatedAt,
          stay.participantId
        );
      }
      const saved = await stays.findByParticipant(stay.participantId);
      if (!saved) throw new Error('Failed to load saved stay record');
      return saved;
    },
  };

  return { hostels, rooms, beds, allocations, stays };
}
