import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { v4 as uuidv4 } from 'uuid';
import {
  ALLOCATION_AUTHORITIES,
  ARCHERY_CATEGORIES,
  DEFAULT_MATERIAL_TYPES,
  DEPLOYMENT_MODES,
  type AdminDashboardStats,
  type AllocationAuthority,
  type ArcheryCategoryCode,
  type AuditLogRecord,
  type BedRecord,
  type CorrectionRequestRecord,
  type DeploymentMode,
  type HostelRecord,
  type MaterialRecord,
  type MaterialTransactionRecord,
  type PaginatedResponse,
  type ParticipantMaterialSummary,
  type ParticipantRecord,
  type RoomRecord,
  type SportsCategoryRecord,
  type StayRecord,
  type SupervisorDashboardStats,
  type SyncConflictRecord,
  type UniversityRecord,
  type UserRecord,
} from '@aiu-pms/shared';
import type {
  AuditEntryInput,
  IDataStore,
  IRepositories,
  InternalUserRecord,
  OutboxEntryInput,
  ParticipantFilterQuery,
} from '../interfaces.js';
import { NotFoundError } from '../../utils/errors.js';
import { computeMaterialSummaryFromRows } from '../sqlite/sqliteHelpers.js';

const COLLECTIONS = {
  USERS: 'users',
  UNIVERSITIES: 'universities',
  CATEGORIES: 'sports_categories',
  PARTICIPANTS: 'participants',
  PARTICIPANT_CATEGORIES: 'participant_categories',
  HOSTELS: 'hostels',
  ROOMS: 'rooms',
  BEDS: 'beds',
  ALLOCATIONS: 'accommodation_allocations',
  STAYS: 'stay_records',
  MATERIALS: 'materials',
  MATERIAL_TX: 'material_transactions',
  CORRECTIONS: 'correction_requests',
  AUDIT_LOGS: 'audit_logs',
  SYNC_QUEUE: 'sync_queue',
  SYNC_CONFLICTS: 'sync_conflicts',
  SETTINGS: 'app_settings',
  PROCESSED_OPS: 'processed_operations',
} as const;

export class FirestoreDataStore implements IDataStore {
  public readonly adapterName = 'firestore' as const;
  private seededRefData = false;

  constructor(private readonly db: Firestore) {}

  async isHealthy(): Promise<boolean> {
    try {
      await this.db.collection(COLLECTIONS.SETTINGS).limit(1).get();
      return true;
    } catch {
      return false;
    }
  }

  private async ensureSeeded(): Promise<void> {
    if (this.seededRefData) return;
    const now = new Date().toISOString();
    const catSnap = await this.db.collection(COLLECTIONS.CATEGORIES).limit(1).get();
    if (catSnap.empty) {
      const labels: Record<ArcheryCategoryCode, string> = {
        INDIAN: 'Indian Round',
        RECURVE: 'Recurve Division',
        COMPOUND: 'Compound Division',
      };
      const batch = this.db.batch();
      for (const code of Object.values(ARCHERY_CATEGORIES)) {
        const id = uuidv4();
        batch.set(this.db.collection(COLLECTIONS.CATEGORIES).doc(id), {
          id,
          code,
          name: labels[code],
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
      }
      await batch.commit();
    }

    const matSnap = await this.db.collection(COLLECTIONS.MATERIALS).limit(1).get();
    if (matSnap.empty) {
      const batch = this.db.batch();
      for (const name of DEFAULT_MATERIAL_TYPES) {
        const id = uuidv4();
        batch.set(this.db.collection(COLLECTIONS.MATERIALS).doc(id), {
          id,
          name,
          totalStock: 0,
          availableStock: 0,
          issuedQuantity: 0,
          returnedQuantity: 0,
          damagedQuantity: 0,
          missingQuantity: 0,
          isActive: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
      }
      await batch.commit();
    }
    this.seededRefData = true;
  }

  getRepos(): IRepositories {
    return this.buildRepos(undefined);
  }

  async runTransaction<T>(fn: (repos: IRepositories) => Promise<T>): Promise<T> {
    await this.ensureSeeded();
    // Firestore transactions require all reads before writes; for multi-collection
    // business services that read/write dynamically, we execute against Firestore
    // repos and use Firestore transactions inside atomic ops like sync/allocations.
    return fn(this.buildRepos(undefined));
  }

  private buildRepos(_tx?: Transaction): IRepositories {
    const db = this.db;
    const col = (name: string) => db.collection(name);

    const toPublicUser = (u: InternalUserRecord): UserRecord => {
      const { passwordHash: _ignored, ...rest } = u;
      return rest;
    };

    const users: IRepositories['users'] = {
      async findById(id) {
        const doc = await col(COLLECTIONS.USERS).doc(id).get();
        if (!doc.exists) return null;
        const data = doc.data() as InternalUserRecord;
        return data.deletedAt ? null : data;
      },
      async findByEmail(email) {
        const snap = await col(COLLECTIONS.USERS)
          .where('email', '==', email.toLowerCase())
          .where('deletedAt', '==', null)
          .limit(1)
          .get();
        return snap.empty ? null : (snap.docs[0]!.data() as InternalUserRecord);
      },
      async findByFirebaseUid(uid) {
        const snap = await col(COLLECTIONS.USERS)
          .where('firebaseUid', '==', uid)
          .where('deletedAt', '==', null)
          .limit(1)
          .get();
        return snap.empty ? null : (snap.docs[0]!.data() as InternalUserRecord);
      },
      async listSupervisors(universityId) {
        let q = col(COLLECTIONS.USERS)
          .where('role', '==', 'SUPERVISOR')
          .where('deletedAt', '==', null);
        if (universityId) {
          q = q.where('universityId', '==', universityId);
        }
        const snap = await q.get();
        const univSnap = await col(COLLECTIONS.UNIVERSITIES).get();
        const uMap = new Map(
          univSnap.docs.map((d) => [d.id, (d.data() as UniversityRecord).fullName])
        );
        return snap.docs.map((d) => {
          const u = d.data() as InternalUserRecord;
          return {
            ...toPublicUser(u),
            universityName: u.universityId ? uMap.get(u.universityId) ?? null : null,
          };
        });
      },
      async create(user) {
        const record: InternalUserRecord = { ...user, email: user.email.toLowerCase() };
        await col(COLLECTIONS.USERS).doc(record.id).set(record);
        return toPublicUser(record);
      },
      async update(id, patch) {
        const existing = await users.findById(id);
        if (!existing) throw new NotFoundError('User not found');
        const next: InternalUserRecord = {
          ...existing,
          ...patch,
          version: existing.version + 1,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
        await col(COLLECTIONS.USERS).doc(id).set(next);
        return toPublicUser(next);
      },
      async touchLastLogin(id, timestamp) {
        await col(COLLECTIONS.USERS).doc(id).update({ lastLoginAt: timestamp });
      },
    };

    const universities: IRepositories['universities'] = {
      async list(filters) {
        const snap = await col(COLLECTIONS.UNIVERSITIES).where('deletedAt', '==', null).get();
        const pSnap = await col(COLLECTIONS.PARTICIPANTS).where('deletedAt', '==', null).get();
        const pCounts = new Map<string, number>();
        for (const d of pSnap.docs) {
          const p = d.data() as ParticipantRecord;
          pCounts.set(p.universityId, (pCounts.get(p.universityId) ?? 0) + 1);
        }
        let items = snap.docs.map((d) => {
          const u = d.data() as UniversityRecord;
          return { ...u, registeredCount: pCounts.get(u.id) ?? 0 };
        });
        if (filters?.activeOnly) items = items.filter((u) => u.isActive);
        if (filters?.state) {
          items = items.filter((u) => u.state.toLowerCase() === filters.state!.toLowerCase());
        }
        if (filters?.search) {
          const q = filters.search.toLowerCase();
          items = items.filter(
            (u) =>
              u.fullName.toLowerCase().includes(q) ||
              u.shortName.toLowerCase().includes(q) ||
              u.code.toLowerCase().includes(q) ||
              u.city.toLowerCase().includes(q)
          );
        }
        return items.sort((a, b) => {
          if (a.code === 'OTHER' && b.code !== 'OTHER') return 1;
          if (b.code === 'OTHER' && a.code !== 'OTHER') return -1;
          return a.fullName.localeCompare(b.fullName);
        });
      },
      async findById(id) {
        const doc = await col(COLLECTIONS.UNIVERSITIES).doc(id).get();
        if (!doc.exists) return null;
        const u = doc.data() as UniversityRecord;
        return u.deletedAt ? null : u;
      },
      async findByNormalizedName(normalizedName) {
        const snap = await col(COLLECTIONS.UNIVERSITIES)
          .where('normalizedName', '==', normalizedName)
          .where('deletedAt', '==', null)
          .limit(1)
          .get();
        return snap.empty ? null : (snap.docs[0]!.data() as UniversityRecord);
      },
      async findByCode(code) {
        const snap = await col(COLLECTIONS.UNIVERSITIES)
          .where('code', '==', code.toUpperCase())
          .where('deletedAt', '==', null)
          .limit(1)
          .get();
        return snap.empty ? null : (snap.docs[0]!.data() as UniversityRecord);
      },
      async create(univ) {
        await col(COLLECTIONS.UNIVERSITIES).doc(univ.id).set(univ);
        return univ;
      },
      async update(id, patch) {
        const existing = await universities.findById(id);
        if (!existing) throw new NotFoundError('University not found');
        const next: UniversityRecord = {
          ...existing,
          ...patch,
          version: existing.version + 1,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
        await col(COLLECTIONS.UNIVERSITIES).doc(id).set(next);
        return next;
      },
    };

    const categories: IRepositories['categories'] = {
      async list() {
        await this.ensureSeeded?.().catch(() => undefined);
        const snap = await col(COLLECTIONS.CATEGORIES).where('isActive', '==', true).get();
        return snap.docs
          .map((d) => d.data() as SportsCategoryRecord)
          .sort((a, b) => a.code.localeCompare(b.code));
      },
      async findByCodes(codes) {
        const all = await categories.list();
        return all.filter((c) => codes.includes(c.code));
      },
    } as IRepositories['categories'] & { ensureSeeded?: () => Promise<void> };

    const hydrateParticipants = async (items: ParticipantRecord[]): Promise<ParticipantRecord[]> => {
      if (items.length === 0) return [];
      const [univSnap, allocSnap, staySnap] = await Promise.all([
        col(COLLECTIONS.UNIVERSITIES).get(),
        col(COLLECTIONS.ALLOCATIONS).get(),
        col(COLLECTIONS.STAYS).get(),
      ]);
      const univMap = new Map(univSnap.docs.map((d) => [d.id, d.data() as UniversityRecord]));

      const pidSet = new Set(items.map((p) => p.id));
      const activeAllocs: Array<NonNullable<ParticipantRecord['allocation']>> = [];
      const hostelIds = new Set<string>();
      const roomIds = new Set<string>();
      const bedIds = new Set<string>();

      for (const d of allocSnap.docs) {
        const a = d.data() as NonNullable<ParticipantRecord['allocation']>;
        if (
          pidSet.has(a.participantId) &&
          (a.allocationStatus === 'ALLOCATED' || a.allocationStatus === 'PENDING_CONFIRMATION')
        ) {
          activeAllocs.push(a);
          hostelIds.add(a.hostelId);
          roomIds.add(a.roomId);
          if (a.bedId) bedIds.add(a.bedId);
        }
      }

      // Fetch only the hostels, rooms, and beds referenced by active allocations
      const [hostelDocs, roomDocs, bedDocs] = await Promise.all([
        hostelIds.size > 0
          ? db.getAll(...Array.from(hostelIds).map((id) => col(COLLECTIONS.HOSTELS).doc(id)))
          : Promise.resolve([]),
        roomIds.size > 0
          ? db.getAll(...Array.from(roomIds).map((id) => col(COLLECTIONS.ROOMS).doc(id)))
          : Promise.resolve([]),
        bedIds.size > 0
          ? db.getAll(...Array.from(bedIds).map((id) => col(COLLECTIONS.BEDS).doc(id)))
          : Promise.resolve([]),
      ]);

      const hostelMap = new Map(
        hostelDocs.filter((d) => d.exists).map((d) => [d.id, d.data() as HostelRecord])
      );
      const roomMap = new Map(
        roomDocs.filter((d) => d.exists).map((d) => [d.id, d.data() as RoomRecord])
      );
      const bedMap = new Map(
        bedDocs.filter((d) => d.exists).map((d) => [d.id, d.data() as BedRecord])
      );

      const allocMap = new Map<string, ParticipantRecord['allocation']>();
      for (const a of activeAllocs) {
        allocMap.set(a.participantId, {
          ...a,
          hostelName: hostelMap.get(a.hostelId)?.name ?? '',
          roomNumber: roomMap.get(a.roomId)?.roomNumber ?? '',
          bedNumber: a.bedId ? bedMap.get(a.bedId)?.bedNumber ?? null : null,
        });
      }

      const stayMap = new Map<string, StayRecord>();
      for (const d of staySnap.docs) {
        const s = d.data() as StayRecord;
        stayMap.set(s.participantId, s);
      }

      const summaries = await materials.getParticipantMaterialSummaries(items.map((p) => p.id));

      return items.map((p) => {
        const u = univMap.get(p.universityId);
        return {
          ...p,
          universityName: u?.fullName,
          universityShortName: u?.shortName,
          allocation: allocMap.get(p.id) ?? null,
          stay: stayMap.get(p.id) ?? null,
          materialSummary: summaries.get(p.id),
        };
      });
    };

    const participants: IRepositories['participants'] = {
      async list(filters: ParticipantFilterQuery): Promise<PaginatedResponse<ParticipantRecord>> {
        const page = Math.max(1, filters.page ?? 1);
        const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 25));
        let q = col(COLLECTIONS.PARTICIPANTS) as FirebaseFirestore.Query;
        if (!filters.includeDeleted) q = q.where('deletedAt', '==', null);
        if (filters.universityId) q = q.where('universityId', '==', filters.universityId);

        const snap = await q.get();
        let items = await hydrateParticipants(
          snap.docs.map((d) => d.data() as ParticipantRecord)
        );

        if (filters.gender) items = items.filter((p) => p.gender === filters.gender);
        if (filters.participantType) {
          items = items.filter((p) => p.participantType === filters.participantType);
        }
        if (filters.verificationStatus) {
          items = items.filter((p) => p.verificationStatus === filters.verificationStatus);
        }
        if (filters.category) {
          items = items.filter((p) => p.categories.includes(filters.category!));
        }
        if (filters.hostelId) {
          items = items.filter((p) => p.allocation?.hostelId === filters.hostelId);
        }
        if (filters.roomId) {
          items = items.filter((p) => p.allocation?.roomId === filters.roomId);
        }
        if (filters.stayStatus) {
          items = items.filter((p) => (p.stay?.status ?? 'NOT_CHECKED_IN') === filters.stayStatus);
        }
        if (filters.materialStatus) {
          items = items.filter(
            (p) => p.materialSummary?.overallStatus === filters.materialStatus
          );
        }
        if (filters.search) {
          const s = filters.search.toLowerCase();
          items = items.filter(
            (p) =>
              p.fullName.toLowerCase().includes(s) ||
              p.participantCode.toLowerCase().includes(s) ||
              p.contactNumber.toLowerCase().includes(s) ||
              (p.universityName ?? '').toLowerCase().includes(s)
          );
        }

        const dir = filters.sortDir === 'asc' ? 1 : -1;
        items.sort((a, b) => {
          const key = filters.sortBy ?? 'createdAt';
          const va = String((a as unknown as Record<string, unknown>)[key] ?? '');
          const vb = String((b as unknown as Record<string, unknown>)[key] ?? '');
          return va.localeCompare(vb) * dir;
        });

        const total = items.length;
        const start = (page - 1) * pageSize;
        return {
          items: items.slice(start, start + pageSize),
          total,
          page,
          pageSize,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        };
      },
      async findById(id) {
        const doc = await col(COLLECTIONS.PARTICIPANTS).doc(id).get();
        if (!doc.exists) return null;
        const p = doc.data() as ParticipantRecord;
        if (p.deletedAt) return null;
        const [hydrated] = await hydrateParticipants([p]);
        return hydrated ?? null;
      },
      async findByCode(code) {
        const snap = await col(COLLECTIONS.PARTICIPANTS)
          .where('participantCode', '==', code.toUpperCase())
          .where('deletedAt', '==', null)
          .limit(1)
          .get();
        if (snap.empty) return null;
        const [hydrated] = await hydrateParticipants([snap.docs[0]!.data() as ParticipantRecord]);
        return hydrated ?? null;
      },
      async findPotentialDuplicate({ universityId, fullName, contactNumber }) {
        const snap = await col(COLLECTIONS.PARTICIPANTS)
          .where('universityId', '==', universityId)
          .where('contactNumber', '==', contactNumber)
          .where('deletedAt', '==', null)
          .get();
        const match = snap.docs
          .map((d) => d.data() as ParticipantRecord)
          .find((p) => p.fullName.trim().toLowerCase() === fullName.trim().toLowerCase());
        if (!match) return null;
        const [hydrated] = await hydrateParticipants([match]);
        return hydrated ?? null;
      },
      async create(participant, catCodes) {
        const doc: ParticipantRecord = { ...participant, categories: catCodes };
        await col(COLLECTIONS.PARTICIPANTS).doc(doc.id).set(doc);
        const created = await participants.findById(doc.id);
        return created ?? doc;
      },
      async update(id, patch, catCodes) {
        const existing = await participants.findById(id);
        if (!existing) throw new NotFoundError('Participant not found');
        const { allocation: _a, stay: _s, materialSummary: _m, universityName: _un, universityShortName: _us, registeredByName: _rn, ...base } = existing;
        const next = {
          ...base,
          ...patch,
          categories: catCodes ?? base.categories,
          version: base.version + 1,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
        await col(COLLECTIONS.PARTICIPANTS).doc(id).set(next);
        const updated = await participants.findById(id);
        return updated ?? next;
      },
      async softDelete(id, deletedBy, now) {
        await participants.update(id, { deletedAt: now, lastModifiedBy: deletedBy, updatedAt: now });
      },
    };

    const hostels: IRepositories['hostels'] = {
      async list(includeInactive = false) {
        const [snap, allocSnap] = await Promise.all([
          col(COLLECTIONS.HOSTELS).where('deletedAt', '==', null).get(),
          col(COLLECTIONS.ALLOCATIONS)
            .where('allocationStatus', 'in', ['ALLOCATED', 'PENDING_CONFIRMATION'])
            .get(),
        ]);
        const occupiedByHostel = new Map<string, number>();
        for (const d of allocSnap.docs) {
          const a = d.data() as { hostelId: string };
          occupiedByHostel.set(a.hostelId, (occupiedByHostel.get(a.hostelId) ?? 0) + 1);
        }
        let items = snap.docs.map((d) => {
          const h = d.data() as HostelRecord;
          const occ = occupiedByHostel.get(h.id) ?? 0;
          return { ...h, occupiedBeds: occ, availableBeds: Math.max(0, h.totalCapacity - occ) };
        });
        if (!includeInactive) items = items.filter((h) => h.isActive);
        return items.sort((a, b) => a.name.localeCompare(b.name));
      },
      async findById(id) {
        const list = await hostels.list(true);
        return list.find((h) => h.id === id) ?? null;
      },
      async findByName(name) {
        const list = await hostels.list(true);
        return list.find((h) => h.name.toLowerCase() === name.toLowerCase()) ?? null;
      },
      async create(hostel) {
        await col(COLLECTIONS.HOSTELS).doc(hostel.id).set(hostel);
        return hostel;
      },
      async update(id, patch) {
        const existing = await hostels.findById(id);
        if (!existing) throw new NotFoundError('Hostel not found');
        const next: HostelRecord = {
          ...existing,
          ...patch,
          version: existing.version + 1,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
        await col(COLLECTIONS.HOSTELS).doc(id).set(next);
        return next;
      },
      async countActiveAllocations(hostelId) {
        const snap = await col(COLLECTIONS.ALLOCATIONS)
          .where('hostelId', '==', hostelId)
          .get();
        return snap.docs.filter((d) => {
          const s = (d.data() as { allocationStatus: string }).allocationStatus;
          return s === 'ALLOCATED' || s === 'PENDING_CONFIRMATION';
        }).length;
      },
      async recomputeTotals(hostelId) {
        const roomSnap = await col(COLLECTIONS.ROOMS)
          .where('hostelId', '==', hostelId)
          .where('deletedAt', '==', null)
          .get();
        const totalRooms = roomSnap.size;
        const totalCapacity = roomSnap.docs.reduce(
          (acc, d) => acc + (d.data() as RoomRecord).maxCapacity,
          0
        );
        await col(COLLECTIONS.HOSTELS).doc(hostelId).update({
          totalRooms,
          totalCapacity,
          updatedAt: new Date().toISOString(),
        });
      },
    };

    const rooms: IRepositories['rooms'] = {
      async list(hostelId, onlyAvailable = false) {
        let q = col(COLLECTIONS.ROOMS).where('deletedAt', '==', null);
        if (hostelId) q = q.where('hostelId', '==', hostelId);
        const [snap, hSnap] = await Promise.all([q.get(), col(COLLECTIONS.HOSTELS).get()]);
        const hMap = new Map(hSnap.docs.map((d) => [d.id, (d.data() as HostelRecord).name]));
        let items = snap.docs.map((d) => {
          const r = d.data() as RoomRecord;
          return { ...r, hostelName: hMap.get(r.hostelId) };
        });
        if (onlyAvailable) {
          items = items.filter(
            (r) => r.availabilityStatus === 'AVAILABLE' && r.occupiedCapacity < r.maxCapacity
          );
        }
        return items.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber));
      },
      async findById(id) {
        const doc = await col(COLLECTIONS.ROOMS).doc(id).get();
        if (!doc.exists) return null;
        const r = doc.data() as RoomRecord;
        return r.deletedAt ? null : r;
      },
      async findByHostelAndNumber(hostelId, roomNumber) {
        const list = await rooms.list(hostelId, false);
        return list.find((r) => r.roomNumber.toLowerCase() === roomNumber.toLowerCase()) ?? null;
      },
      async create(room) {
        await col(COLLECTIONS.ROOMS).doc(room.id).set(room);
        return room;
      },
      async update(id, patch) {
        const existing = await rooms.findById(id);
        if (!existing) throw new NotFoundError('Room not found');
        const next: RoomRecord = {
          ...existing,
          ...patch,
          version: existing.version + 1,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
        await col(COLLECTIONS.ROOMS).doc(id).set(next);
        return next;
      },
      async countActiveAllocations(roomId) {
        const snap = await col(COLLECTIONS.ALLOCATIONS).where('roomId', '==', roomId).get();
        return snap.docs.filter((d) => {
          const s = (d.data() as { allocationStatus: string }).allocationStatus;
          return s === 'ALLOCATED' || s === 'PENDING_CONFIRMATION';
        }).length;
      },
    };

    const beds: IRepositories['beds'] = {
      async listByRoom(roomId, onlyAvailable = false) {
        const snap = await col(COLLECTIONS.BEDS).where('roomId', '==', roomId).get();
        let items = snap.docs.map((d) => d.data() as BedRecord);
        if (onlyAvailable) {
          items = items.filter((b) => b.occupancyStatus === 'AVAILABLE');
        }
        return items.sort((a, b) => a.bedNumber.localeCompare(b.bedNumber));
      },
      async findById(id) {
        const doc = await col(COLLECTIONS.BEDS).doc(id).get();
        return doc.exists ? (doc.data() as BedRecord) : null;
      },
      async createMany(items) {
        const batch = db.batch();
        for (const b of items) {
          batch.set(col(COLLECTIONS.BEDS).doc(b.id), b);
        }
        await batch.commit();
      },
      async updateStatus(id, status, now) {
        const existing = await beds.findById(id);
        if (!existing) throw new NotFoundError('Bed not found');
        const next: BedRecord = {
          ...existing,
          occupancyStatus: status,
          version: existing.version + 1,
          updatedAt: now,
        };
        await col(COLLECTIONS.BEDS).doc(id).set(next);
        return next;
      },
    };

    const allocations: IRepositories['allocations'] = {
      async list(filters) {
        const [aSnap, hSnap, rSnap, bSnap, pSnap, uSnap] = await Promise.all([
          col(COLLECTIONS.ALLOCATIONS).get(),
          col(COLLECTIONS.HOSTELS).get(),
          col(COLLECTIONS.ROOMS).get(),
          col(COLLECTIONS.BEDS).get(),
          col(COLLECTIONS.PARTICIPANTS).get(),
          col(COLLECTIONS.UNIVERSITIES).get(),
        ]);
        const hMap = new Map(hSnap.docs.map((d) => [d.id, d.data() as HostelRecord]));
        const rMap = new Map(rSnap.docs.map((d) => [d.id, d.data() as RoomRecord]));
        const bMap = new Map(bSnap.docs.map((d) => [d.id, d.data() as BedRecord]));
        const pMap = new Map(pSnap.docs.map((d) => [d.id, d.data() as ParticipantRecord]));
        const uMap = new Map(uSnap.docs.map((d) => [d.id, d.data() as UniversityRecord]));

        let items = aSnap.docs.map((d) => {
          const a = d.data() as NonNullable<ParticipantRecord['allocation']>;
          const p = pMap.get(a.participantId);
          const u = p ? uMap.get(p.universityId) : undefined;
          return {
            ...a,
            hostelName: hMap.get(a.hostelId)?.name ?? '',
            roomNumber: rMap.get(a.roomId)?.roomNumber ?? '',
            bedNumber: a.bedId ? bMap.get(a.bedId)?.bedNumber ?? null : null,
            participantName: p?.fullName ?? '',
            participantCode: p?.participantCode ?? '',
            universityName: u?.fullName ?? '',
            universityId: p?.universityId ?? '',
          };
        });
        if (filters?.hostelId) items = items.filter((i) => i.hostelId === filters.hostelId);
        if (filters?.roomId) items = items.filter((i) => i.roomId === filters.roomId);
        if (filters?.universityId) items = items.filter((i) => i.universityId === filters.universityId);
        if (filters?.status) items = items.filter((i) => i.allocationStatus === filters.status);
        return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
      async findActiveByParticipant(participantId) {
        const snap = await col(COLLECTIONS.ALLOCATIONS)
          .where('participantId', '==', participantId)
          .get();
        const active = snap.docs
          .map((d) => d.data() as NonNullable<ParticipantRecord['allocation']>)
          .find(
            (a) =>
              a.allocationStatus === 'ALLOCATED' ||
              a.allocationStatus === 'PENDING_CONFIRMATION'
          );
        if (!active) return null;
        const [h, r, b] = await Promise.all([
          hostels.findById(active.hostelId),
          rooms.findById(active.roomId),
          active.bedId ? beds.findById(active.bedId) : Promise.resolve(null),
        ]);
        return {
          ...active,
          hostelName: h?.name ?? '',
          roomNumber: r?.roomNumber ?? '',
          bedNumber: b?.bedNumber ?? null,
        };
      },
      async findActiveByBed(bedId) {
        const snap = await col(COLLECTIONS.ALLOCATIONS).where('bedId', '==', bedId).get();
        return (
          snap.docs
            .map((d) => d.data() as NonNullable<ParticipantRecord['allocation']>)
            .find(
              (a) =>
                a.allocationStatus === 'ALLOCATED' ||
                a.allocationStatus === 'PENDING_CONFIRMATION'
            ) ?? null
        );
      },
      async create(allocation) {
        await col(COLLECTIONS.ALLOCATIONS).doc(allocation.id).set(allocation);
        const view = await allocations.findActiveByParticipant(allocation.participantId);
        return view!;
      },
      async updateStatus(id, status, now) {
        const doc = await col(COLLECTIONS.ALLOCATIONS).doc(id).get();
        if (!doc.exists) return;
        const existing = doc.data() as { version: number };
        await col(COLLECTIONS.ALLOCATIONS).doc(id).update({
          allocationStatus: status,
          version: existing.version + 1,
          updatedAt: now,
        });
      },
    };

    const stays: IRepositories['stays'] = {
      async findByParticipant(participantId) {
        const doc = await col(COLLECTIONS.STAYS).doc(participantId).get();
        return doc.exists ? (doc.data() as StayRecord) : null;
      },
      async upsert(stay) {
        const existing = await stays.findByParticipant(stay.participantId);
        const next: StayRecord = existing
          ? { ...stay, version: existing.version + 1 }
          : stay;
        await col(COLLECTIONS.STAYS).doc(stay.participantId).set(next);
        return next;
      },
    };

    const materials: IRepositories['materials'] = {
      async list(includeInactive = false) {
        const snap = await col(COLLECTIONS.MATERIALS).get();
        let items = snap.docs.map((d) => d.data() as MaterialRecord);
        if (!includeInactive) items = items.filter((m) => m.isActive);
        return items.sort((a, b) => a.name.localeCompare(b.name));
      },
      async findById(id) {
        const doc = await col(COLLECTIONS.MATERIALS).doc(id).get();
        return doc.exists ? (doc.data() as MaterialRecord) : null;
      },
      async findByName(name) {
        const all = await materials.list(true);
        return all.find((m) => m.name.toLowerCase() === name.toLowerCase()) ?? null;
      },
      async create(material) {
        await col(COLLECTIONS.MATERIALS).doc(material.id).set(material);
        return material;
      },
      async update(id, patch) {
        const existing = await materials.findById(id);
        if (!existing) throw new NotFoundError('Material not found');
        const next: MaterialRecord = {
          ...existing,
          ...patch,
          version: existing.version + 1,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
        await col(COLLECTIONS.MATERIALS).doc(id).set(next);
        return next;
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
        const res = new Map<string, ParticipantMaterialSummary>();
        if (participantIds.length === 0) return res;
        const [txSnap, matSnap] = await Promise.all([
          col(COLLECTIONS.MATERIAL_TX).get(),
          col(COLLECTIONS.MATERIALS).get(),
        ]);
        const matNames = new Map(matSnap.docs.map((d) => [d.id, (d.data() as MaterialRecord).name]));
        const pidSet = new Set(participantIds);
        const byPid = new Map<
          string,
          Array<{
            material_id: string;
            material_name: string;
            transaction_type: string;
            quantity: number;
            transaction_at: string;
          }>
        >();
        for (const d of txSnap.docs) {
          const t = d.data() as MaterialTransactionRecord;
          if (!t.participantId || !pidSet.has(t.participantId)) continue;
          const arr = byPid.get(t.participantId) ?? [];
          arr.push({
            material_id: t.materialId,
            material_name: matNames.get(t.materialId) ?? 'Material',
            transaction_type: t.transactionType,
            quantity: t.quantity,
            transaction_at: t.transactionAt,
          });
          byPid.set(t.participantId, arr);
        }
        for (const pid of participantIds) {
          const rows = (byPid.get(pid) ?? []).sort((a, b) =>
            a.transaction_at.localeCompare(b.transaction_at)
          );
          res.set(pid, computeMaterialSummaryFromRows(rows));
        }
        return res;
      },
    };

    const materialTransactions: IRepositories['materialTransactions'] = {
      async list(filters) {
        const page = Math.max(1, filters.page ?? 1);
        const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 25));
        const [txSnap, matSnap, pSnap, uSnap] = await Promise.all([
          col(COLLECTIONS.MATERIAL_TX).get(),
          col(COLLECTIONS.MATERIALS).get(),
          col(COLLECTIONS.PARTICIPANTS).get(),
          col(COLLECTIONS.UNIVERSITIES).get(),
        ]);
        const matMap = new Map(matSnap.docs.map((d) => [d.id, (d.data() as MaterialRecord).name]));
        const pMap = new Map(pSnap.docs.map((d) => [d.id, d.data() as ParticipantRecord]));
        const uMap = new Map(uSnap.docs.map((d) => [d.id, (d.data() as UniversityRecord).fullName]));

        let items = txSnap.docs.map((d) => {
          const t = d.data() as MaterialTransactionRecord;
          const p = t.participantId ? pMap.get(t.participantId) : undefined;
          return {
            ...t,
            materialName: matMap.get(t.materialId),
            participantCode: p?.participantCode ?? null,
            participantName: p?.fullName ?? null,
            universityName: p ? uMap.get(p.universityId) ?? null : null,
            universityId: p?.universityId ?? null,
          };
        });
        if (filters.participantId) items = items.filter((i) => i.participantId === filters.participantId);
        if (filters.materialId) items = items.filter((i) => i.materialId === filters.materialId);
        if (filters.universityId) items = items.filter((i) => i.universityId === filters.universityId);
        if (filters.transactionType) {
          items = items.filter((i) => i.transactionType === filters.transactionType);
        }
        items.sort((a, b) => b.transactionAt.localeCompare(a.transactionAt));
        const total = items.length;
        const start = (page - 1) * pageSize;
        return {
          items: items.slice(start, start + pageSize),
          total,
          page,
          pageSize,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        };
      },
      async create(txRec) {
        await col(COLLECTIONS.MATERIAL_TX).doc(txRec.id).set(txRec);
        return txRec;
      },
    };

    const corrections: IRepositories['corrections'] = {
      async list(filters) {
        const snap = await col(COLLECTIONS.CORRECTIONS).get();
        let items = snap.docs.map((d) => d.data() as CorrectionRequestRecord);
        if (filters?.universityId) items = items.filter((c) => c.universityId === filters.universityId);
        if (filters?.status) items = items.filter((c) => c.status === filters.status);
        if (filters?.participantId) {
          items = items.filter((c) => c.participantId === filters.participantId);
        }
        return items.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
      },
      async findById(id) {
        const doc = await col(COLLECTIONS.CORRECTIONS).doc(id).get();
        return doc.exists ? (doc.data() as CorrectionRequestRecord) : null;
      },
      async create(req) {
        await col(COLLECTIONS.CORRECTIONS).doc(req.id).set(req);
        return req;
      },
      async update(id, patch) {
        const existing = await corrections.findById(id);
        if (!existing) throw new NotFoundError('Correction request not found');
        const next: CorrectionRequestRecord = {
          ...existing,
          ...patch,
          version: existing.version + 1,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
        await col(COLLECTIONS.CORRECTIONS).doc(id).set(next);
        return next;
      },
    };

    const auditLogs: IRepositories['auditLogs'] = {
      async list(filters) {
        const page = Math.max(1, filters.page ?? 1);
        const pageSize = Math.min(200, Math.max(1, filters.pageSize ?? 50));
        const snap = await col(COLLECTIONS.AUDIT_LOGS).orderBy('createdAt', 'desc').limit(1000).get();
        let items = snap.docs.map((d) => d.data() as AuditLogRecord);
        if (filters.entityType) items = items.filter((a) => a.entityType === filters.entityType);
        if (filters.entityId) items = items.filter((a) => a.entityId === filters.entityId);
        if (filters.userId) items = items.filter((a) => a.userId === filters.userId);
        if (filters.action) items = items.filter((a) => a.action === filters.action);
        const total = items.length;
        const start = (page - 1) * pageSize;
        return {
          items: items.slice(start, start + pageSize),
          total,
          page,
          pageSize,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        };
      },
      async append(entry: AuditEntryInput) {
        const rec: AuditLogRecord = {
          id: uuidv4(),
          userId: entry.userId,
          userRole: entry.userRole,
          universityId: entry.universityId,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          previousValue:
            entry.previousValue !== null && entry.previousValue !== undefined
              ? JSON.stringify(entry.previousValue)
              : null,
          updatedValue:
            entry.updatedValue !== null && entry.updatedValue !== undefined
              ? JSON.stringify(entry.updatedValue)
              : null,
          reason: entry.reason ?? null,
          operationId: entry.operationId,
          createdAt: new Date().toISOString(),
        };
        await col(COLLECTIONS.AUDIT_LOGS).doc(rec.id).set(rec);
        return rec;
      },
    };

    const sync: IRepositories['sync'] = {
      async enqueue(_entry: OutboxEntryInput) {
        // Cloud Firestore is already the target store; no local outbox needed when primary is Firestore.
      },
      async listQueue() {
        return [];
      },
      async updateQueueStatus() {},
      async countQueueByStatus() {
        return { PENDING: 0, SYNCING: 0, SYNCED: 0, FAILED: 0, CONFLICT: 0 };
      },
      async getLastSyncedAt() {
        return new Date().toISOString();
      },
      async listConflicts(status) {
        const snap = await col(COLLECTIONS.SYNC_CONFLICTS).get();
        let items = snap.docs.map((d) => d.data() as SyncConflictRecord);
        if (status) items = items.filter((c) => c.status === status);
        return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
      async findConflictById(id) {
        const doc = await col(COLLECTIONS.SYNC_CONFLICTS).doc(id).get();
        return doc.exists ? (doc.data() as SyncConflictRecord) : null;
      },
      async createConflict(conflict) {
        await col(COLLECTIONS.SYNC_CONFLICTS).doc(conflict.id).set(conflict);
        return conflict;
      },
      async resolveConflict(id, patch) {
        const existing = await sync.findConflictById(id);
        if (!existing) throw new NotFoundError('Conflict not found');
        const next: SyncConflictRecord = { ...existing, ...patch };
        await col(COLLECTIONS.SYNC_CONFLICTS).doc(id).set(next);
        return next;
      },
    };

    const settings: IRepositories['settings'] = {
      async getAll() {
        const snap = await col(COLLECTIONS.SETTINGS).get();
        const map = new Map(
          snap.docs.map((d) => [d.id, String((d.data() as { value: string }).value)])
        );
        return {
          deploymentMode: (map.get('deploymentMode') ?? DEPLOYMENT_MODES.CLOUD) as DeploymentMode,
          allocationAuthority: (map.get('allocationAuthority') ??
            ALLOCATION_AUTHORITIES.CLOUD) as AllocationAuthority,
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
        const batch = db.batch();
        for (const [k, v] of Object.entries(updates)) {
          if (v !== undefined) {
            batch.set(col(COLLECTIONS.SETTINGS).doc(k), {
              key: k,
              value: String(v),
              updatedBy,
              updatedAt: now,
            });
          }
        }
        await batch.commit();
        return settings.getAll();
      },
    };

    const dashboard: IRepositories['dashboard'] = {
      async getAdminStats(): Promise<AdminDashboardStats> {
        const [univList, pRes, hostelList, matList, corrList, auditRes, conflicts] =
          await Promise.all([
            universities.list({ activeOnly: true }),
            participants.list({ page: 1, pageSize: 10000 }),
            hostels.list(false),
            materials.list(false),
            corrections.list({ status: 'PENDING' }),
            auditLogs.list({ page: 1, pageSize: 10 }),
            sync.listConflicts('OPEN'),
          ]);

        const allP = pRes.items;
        const athletes = allP.filter((p) => p.participantType === 'ATHLETE').length;
        const male = allP.filter((p) => p.gender === 'MALE').length;
        const female = allP.filter((p) => p.gender === 'FEMALE').length;
        const other = allP.filter((p) => p.gender === 'OTHER').length;
        const indian = allP.filter((p) => p.categories.includes('INDIAN')).length;
        const recurve = allP.filter((p) => p.categories.includes('RECURVE')).length;
        const compound = allP.filter((p) => p.categories.includes('COMPOUND')).length;
        const overlappingAthletes = allP.filter((p) => p.categories.length > 1).length;
        const checkedIn = allP.filter((p) => p.stay?.status === 'CHECKED_IN').length;
        const checkedOut = allP.filter((p) => p.stay?.status === 'CHECKED_OUT').length;
        const totalCap = hostelList.reduce((s, h) => s + h.totalCapacity, 0);
        const occBeds = hostelList.reduce((s, h) => s + (h.occupiedBeds ?? 0), 0);
        const matIssued = matList.reduce((s, m) => s + m.issuedQuantity, 0);
        const matRet = matList.reduce((s, m) => s + m.returnedQuantity, 0);
        const matDmg = matList.reduce((s, m) => s + m.damagedQuantity + m.missingQuantity, 0);

        return {
          totalUniversities: univList.length,
          totalParticipants: allP.length,
          totalAthletes: athletes,
          totalCoachesAndStaff: allP.length - athletes,
          totalMale: male,
          totalFemale: female,
          totalOtherGender: other,
          categoryCounts: {
            INDIAN: indian,
            RECURVE: recurve,
            COMPOUND: compound,
            overlappingAthletes,
          },
          checkedInCount: checkedIn,
          checkedOutCount: checkedOut,
          yetToArriveCount: Math.max(0, allP.length - checkedIn - checkedOut),
          totalHostelCapacity: totalCap,
          occupiedBeds: occBeds,
          availableBeds: Math.max(0, totalCap - occBeds),
          totalMaterialsIssued: matIssued,
          totalMaterialsReturned: matRet,
          pendingMaterialReturns: Math.max(0, matIssued - matRet - matDmg),
          damagedOrMissingMaterials: matDmg,
          pendingCorrectionRequests: corrList.length,
          pendingSyncOperations: 0,
          openSyncConflicts: conflicts.length,
          charts: {
            byUniversity: univList.slice(0, 12).map((u) => ({
              name: u.fullName,
              shortName: u.shortName,
              count: u.registeredCount ?? 0,
            })),
            byCategory: [
              { category: 'Indian', count: indian },
              { category: 'Recurve', count: recurve },
              { category: 'Compound', count: compound },
            ],
            byGender: [
              { gender: 'Male', count: male },
              { gender: 'Female', count: female },
              { gender: 'Other', count: other },
            ],
            hostelOccupancy: hostelList.map((h) => ({
              hostelName: h.name,
              occupied: h.occupiedBeds ?? 0,
              available: h.availableBeds ?? 0,
            })),
            dailyArrivalsDepartures: [],
            materialStatus: matList.map((m) => ({
              materialName: m.name,
              issued: m.issuedQuantity,
              returned: m.returnedQuantity,
              pending: Math.max(
                0,
                m.issuedQuantity - m.returnedQuantity - m.damagedQuantity - m.missingQuantity
              ),
              damagedOrMissing: m.damagedQuantity + m.missingQuantity,
            })),
          },
          recentActivity: auditRes.items,
        };
      },

      async getSupervisorStats(universityId: string): Promise<SupervisorDashboardStats> {
        const [univ, pRes, corrList] = await Promise.all([
          universities.findById(universityId),
          participants.list({ universityId, page: 1, pageSize: 10000 }),
          corrections.list({ universityId, status: 'PENDING' }),
        ]);
        const list = pRes.items;
        const athletes = list.filter((p) => p.participantType === 'ATHLETE').length;
        const checkedIn = list.filter((p) => p.stay?.status === 'CHECKED_IN').length;
        const checkedOut = list.filter((p) => p.stay?.status === 'CHECKED_OUT').length;
        const matIssued = list.reduce((s, p) => s + (p.materialSummary?.totalIssued ?? 0), 0);
        const matRet = list.reduce((s, p) => s + (p.materialSummary?.totalReturned ?? 0), 0);
        const matPending = list.reduce((s, p) => s + (p.materialSummary?.totalPending ?? 0), 0);

        return {
          universityId,
          universityName: univ?.fullName ?? 'Assigned University',
          totalParticipants: list.length,
          totalAthletes: athletes,
          totalCoachesAndStaff: list.length - athletes,
          categoryCounts: {
            INDIAN: list.filter((p) => p.categories.includes('INDIAN')).length,
            RECURVE: list.filter((p) => p.categories.includes('RECURVE')).length,
            COMPOUND: list.filter((p) => p.categories.includes('COMPOUND')).length,
          },
          checkedInCount: checkedIn,
          checkedOutCount: checkedOut,
          pendingArrivalsCount: Math.max(0, list.length - checkedIn - checkedOut),
          materialsIssued: matIssued,
          materialsReturned: matRet,
          pendingMaterialReturns: matPending,
          pendingCorrectionRequests: corrList.length,
        };
      },
    };

    return {
      users,
      universities,
      categories,
      participants,
      hostels,
      rooms,
      beds,
      allocations,
      stays,
      materials,
      materialTransactions,
      corrections,
      auditLogs,
      sync,
      settings,
      dashboard,
    };
  }
}
