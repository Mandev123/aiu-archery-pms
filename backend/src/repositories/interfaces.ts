import type {
  AccommodationAllocationRecord,
  AccommodationAllocationView,
  AdminDashboardStats,
  AppSettingsMap,
  ArcheryCategoryCode,
  AuditLogRecord,
  BedOccupancyStatus,
  BedRecord,
  CorrectionRequestRecord,
  HostelRecord,
  MaterialRecord,
  MaterialTransactionRecord,
  PaginatedResponse,
  ParticipantMaterialSummary,
  ParticipantRecord,
  RoomRecord,
  SportsCategoryRecord,
  StayRecord,
  SupervisorDashboardStats,
  SyncConflictRecord,
  SyncQueueRecord,
  SyncStatus,
  UniversityRecord,
  UserRecord,
} from '@aiu-pms/shared';

export interface ParticipantFilterQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  universityId?: string;
  gender?: string;
  participantType?: string;
  category?: ArcheryCategoryCode;
  hostelId?: string;
  roomId?: string;
  stayStatus?: string;
  materialStatus?: string;
  verificationStatus?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  includeDeleted?: boolean;
}

export interface AuditFilterQuery {
  page?: number;
  pageSize?: number;
  entityType?: string;
  entityId?: string;
  userId?: string;
  action?: string;
}

export interface MaterialTxFilterQuery {
  page?: number;
  pageSize?: number;
  participantId?: string;
  materialId?: string;
  universityId?: string;
  transactionType?: string;
}

export interface OutboxEntryInput {
  operationId: string;
  entityType: string;
  entityId: string;
  operationType: string;
  recordVersion: number;
  baseVersion: number;
  payload: Record<string, unknown>;
  operatorId: string;
}

export interface AuditEntryInput {
  userId: string;
  userRole: string;
  universityId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  previousValue: unknown;
  updatedValue: unknown;
  reason?: string | null;
  operationId: string;
}

export interface InternalUserRecord extends UserRecord {
  passwordHash: string | null;
}

export interface IDataStore {
  readonly adapterName: 'sqlite' | 'firestore';
  isHealthy(): Promise<boolean>;
  runTransaction<T>(fn: (repos: IRepositories) => Promise<T>): Promise<T>;
  getRepos(): IRepositories;
}

export interface IRepositories {
  users: {
    findById(id: string): Promise<InternalUserRecord | null>;
    findByEmail(email: string): Promise<InternalUserRecord | null>;
    findByFirebaseUid(uid: string): Promise<InternalUserRecord | null>;
    listSupervisors(universityId?: string): Promise<UserRecord[]>;
    create(user: InternalUserRecord): Promise<UserRecord>;
    update(id: string, patch: Partial<InternalUserRecord>): Promise<UserRecord>;
    touchLastLogin(id: string, timestamp: string): Promise<void>;
  };

  universities: {
    list(filters?: { search?: string; state?: string; activeOnly?: boolean }): Promise<UniversityRecord[]>;
    findById(id: string): Promise<UniversityRecord | null>;
    findByNormalizedName(normalizedName: string): Promise<UniversityRecord | null>;
    findByCode(code: string): Promise<UniversityRecord | null>;
    create(univ: UniversityRecord): Promise<UniversityRecord>;
    update(id: string, patch: Partial<UniversityRecord>): Promise<UniversityRecord>;
  };

  categories: {
    list(): Promise<SportsCategoryRecord[]>;
    findByCodes(codes: ArcheryCategoryCode[]): Promise<SportsCategoryRecord[]>;
  };

  participants: {
    list(filters: ParticipantFilterQuery): Promise<PaginatedResponse<ParticipantRecord>>;
    findById(id: string): Promise<ParticipantRecord | null>;
    findByCode(code: string): Promise<ParticipantRecord | null>;
    findPotentialDuplicate(input: {
      universityId: string;
      fullName: string;
      contactNumber: string;
    }): Promise<ParticipantRecord | null>;
    create(
      participant: Omit<ParticipantRecord, 'allocation' | 'stay' | 'materialSummary'>,
      categories: ArcheryCategoryCode[]
    ): Promise<ParticipantRecord>;
    update(
      id: string,
      patch: Partial<ParticipantRecord>,
      categories?: ArcheryCategoryCode[]
    ): Promise<ParticipantRecord>;
    softDelete(id: string, deletedBy: string, now: string): Promise<void>;
  };

  hostels: {
    list(includeInactive?: boolean): Promise<HostelRecord[]>;
    findById(id: string): Promise<HostelRecord | null>;
    findByName(name: string): Promise<HostelRecord | null>;
    create(hostel: HostelRecord): Promise<HostelRecord>;
    update(id: string, patch: Partial<HostelRecord>): Promise<HostelRecord>;
    countActiveAllocations(hostelId: string): Promise<number>;
    recomputeTotals(hostelId: string): Promise<void>;
  };

  rooms: {
    list(hostelId?: string, onlyAvailable?: boolean): Promise<RoomRecord[]>;
    findById(id: string): Promise<RoomRecord | null>;
    findByHostelAndNumber(hostelId: string, roomNumber: string): Promise<RoomRecord | null>;
    create(room: RoomRecord): Promise<RoomRecord>;
    update(id: string, patch: Partial<RoomRecord>): Promise<RoomRecord>;
    countActiveAllocations(roomId: string): Promise<number>;
  };

  beds: {
    listByRoom(roomId: string, onlyAvailable?: boolean): Promise<BedRecord[]>;
    findById(id: string): Promise<BedRecord | null>;
    createMany(beds: BedRecord[]): Promise<void>;
    updateStatus(id: string, status: BedOccupancyStatus, now: string): Promise<BedRecord>;
  };

  allocations: {
    list(filters?: { hostelId?: string; roomId?: string; universityId?: string; status?: string }): Promise<
      Array<AccommodationAllocationView & { participantName: string; participantCode: string; universityName: string }>
    >;
    findActiveByParticipant(participantId: string): Promise<AccommodationAllocationView | null>;
    findActiveByBed(bedId: string): Promise<AccommodationAllocationRecord | null>;
    create(allocation: AccommodationAllocationRecord): Promise<AccommodationAllocationView>;
    updateStatus(id: string, status: AccommodationAllocationRecord['allocationStatus'], now: string): Promise<void>;
  };

  stays: {
    findByParticipant(participantId: string): Promise<StayRecord | null>;
    upsert(stay: StayRecord): Promise<StayRecord>;
  };

  materials: {
    list(includeInactive?: boolean): Promise<MaterialRecord[]>;
    findById(id: string): Promise<MaterialRecord | null>;
    findByName(name: string): Promise<MaterialRecord | null>;
    create(material: MaterialRecord): Promise<MaterialRecord>;
    update(id: string, patch: Partial<MaterialRecord>): Promise<MaterialRecord>;
    getParticipantMaterialSummary(participantId: string): Promise<ParticipantMaterialSummary>;
    getParticipantMaterialSummaries(participantIds: string[]): Promise<Map<string, ParticipantMaterialSummary>>;
  };

  materialTransactions: {
    list(filters: MaterialTxFilterQuery): Promise<PaginatedResponse<MaterialTransactionRecord>>;
    create(tx: MaterialTransactionRecord): Promise<MaterialTransactionRecord>;
  };

  corrections: {
    list(filters?: { universityId?: string; status?: string; participantId?: string }): Promise<CorrectionRequestRecord[]>;
    findById(id: string): Promise<CorrectionRequestRecord | null>;
    create(req: CorrectionRequestRecord): Promise<CorrectionRequestRecord>;
    update(id: string, patch: Partial<CorrectionRequestRecord>): Promise<CorrectionRequestRecord>;
  };

  auditLogs: {
    list(filters: AuditFilterQuery): Promise<PaginatedResponse<AuditLogRecord>>;
    append(entry: AuditEntryInput): Promise<AuditLogRecord>;
  };

  sync: {
    enqueue(entry: OutboxEntryInput): Promise<void>;
    listQueue(status?: SyncStatus, limit?: number): Promise<SyncQueueRecord[]>;
    updateQueueStatus(
      operationId: string,
      status: SyncStatus,
      errorDetails?: string | null,
      incrementRetry?: boolean
    ): Promise<void>;
    countQueueByStatus(): Promise<Record<SyncStatus, number>>;
    getLastSyncedAt(): Promise<string | null>;
    listConflicts(status?: string): Promise<SyncConflictRecord[]>;
    findConflictById(id: string): Promise<SyncConflictRecord | null>;
    createConflict(conflict: SyncConflictRecord): Promise<SyncConflictRecord>;
    resolveConflict(
      id: string,
      patch: Pick<SyncConflictRecord, 'status' | 'resolvedBy' | 'resolvedAt' | 'resolutionNotes'>
    ): Promise<SyncConflictRecord>;
  };

  settings: {
    getAll(): Promise<AppSettingsMap>;
    setMany(updates: Partial<Record<keyof AppSettingsMap, string>>, updatedBy: string): Promise<AppSettingsMap>;
  };

  dashboard: {
    getAdminStats(): Promise<AdminDashboardStats>;
    getSupervisorStats(universityId: string): Promise<SupervisorDashboardStats>;
  };
}
