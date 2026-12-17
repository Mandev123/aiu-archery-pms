import type {
  AllocationAuthority,
  AllocationStatus,
  ArcheryCategoryCode,
  BedOccupancyStatus,
  ConflictStatus,
  CorrectionStatus,
  DeploymentMode,
  Gender,
  HostelType,
  MaterialCondition,
  MaterialStatus,
  MaterialTransactionType,
  ParticipantType,
  RoomAvailabilityStatus,
  StayStatus,
  SyncStatus,
  UniversityRegistrationStatus,
  UserRole,
  VerificationStatus,
} from '../constants/index.js';

export interface AuthUser {
  id: string;
  firebaseUid: string | null;
  email: string;
  fullName: string;
  contactNumber: string;
  role: UserRole;
  universityId: string | null;
  universityName?: string | null;
  isActive: boolean;
  authMode: 'firebase' | 'local' | 'offline';
  sessionExpiresAt: string;
}

export interface UserRecord {
  id: string;
  firebaseUid: string | null;
  fullName: string;
  email: string;
  contactNumber: string;
  role: UserRole;
  universityId: string | null;
  universityName?: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface UniversityRecord {
  id: string;
  code: string;
  fullName: string;
  normalizedName: string;
  shortName: string;
  state: string;
  city: string;
  officialEmail: string;
  contactNumber: string;
  teamManagerName: string;
  teamManagerContact: string;
  expectedParticipants: number;
  registrationStatus: UniversityRegistrationStatus;
  isActive: boolean;
  remarks: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  registeredCount?: number;
}

export interface SportsCategoryRecord {
  id: string;
  code: ArcheryCategoryCode;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ParticipantRecord {
  id: string;
  participantCode: string;
  universityId: string;
  universityName?: string;
  universityShortName?: string;
  fullName: string;
  gender: Gender;
  contactNumber: string;
  emergencyContactNumber: string;
  email: string | null;
  participantType: ParticipantType;
  remarks: string | null;
  categories: ArcheryCategoryCode[];
  registeredBy: string;
  registeredByName?: string;
  registeredByRole: UserRole;
  lastModifiedBy: string;
  verificationStatus: VerificationStatus;
  isLocked: boolean;
  syncStatus: SyncStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  // Joined operational views
  allocation?: AccommodationAllocationView | null;
  stay?: StayRecord | null;
  materialSummary?: ParticipantMaterialSummary;
}

export interface HostelRecord {
  id: string;
  name: string;
  hostelType: HostelType;
  totalRooms: number;
  totalCapacity: number;
  occupiedBeds?: number;
  availableBeds?: number;
  supervisorName: string;
  supervisorContact: string;
  isActive: boolean;
  remarks: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface RoomRecord {
  id: string;
  hostelId: string;
  hostelName?: string;
  roomNumber: string;
  floor: string | null;
  maxCapacity: number;
  occupiedCapacity: number;
  availabilityStatus: RoomAvailabilityStatus;
  remarks: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface BedRecord {
  id: string;
  roomId: string;
  roomNumber?: string;
  hostelId?: string;
  hostelName?: string;
  bedNumber: string;
  occupancyStatus: BedOccupancyStatus;
  occupantParticipantId?: string | null;
  occupantName?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccommodationAllocationRecord {
  id: string;
  participantId: string;
  hostelId: string;
  roomId: string;
  bedId: string | null;
  allocationStatus: AllocationStatus;
  expectedArrivalDate: string | null;
  expectedDepartureDate: string | null;
  remarks: string | null;
  allocatedBy: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccommodationAllocationView extends AccommodationAllocationRecord {
  hostelName: string;
  roomNumber: string;
  bedNumber: string | null;
}

export interface StayRecord {
  id: string;
  participantId: string;
  allocationId: string | null;
  checkInAt: string | null;
  checkInRecordedAt: string | null;
  checkInBy: string | null;
  checkInRemarks: string | null;
  checkOutAt: string | null;
  checkOutRecordedAt: string | null;
  checkOutBy: string | null;
  checkOutRemarks: string | null;
  status: StayStatus;
  exceptionReason: string | null;
  exceptionApprovedBy: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialRecord {
  id: string;
  name: string;
  totalStock: number;
  availableStock: number;
  issuedQuantity: number;
  returnedQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialTransactionRecord {
  id: string;
  participantId: string | null;
  participantCode?: string | null;
  participantName?: string | null;
  universityName?: string | null;
  materialId: string;
  materialName?: string;
  transactionType: MaterialTransactionType;
  quantity: number;
  condition: MaterialCondition;
  transactionAt: string;
  recordedAt: string;
  performedBy: string;
  performedByName?: string;
  remarks: string | null;
  version: number;
  createdAt: string;
}

export interface ParticipantMaterialBalance {
  materialId: string;
  materialName: string;
  issued: number;
  returned: number;
  damaged: number;
  missing: number;
  outstanding: number;
  status: MaterialStatus;
  lastIssuedAt: string | null;
  lastReturnedAt: string | null;
}

export interface ParticipantMaterialSummary {
  overallStatus: MaterialStatus;
  totalIssued: number;
  totalReturned: number;
  totalPending: number;
  totalDamagedOrMissing: number;
  items: ParticipantMaterialBalance[];
}

export interface CorrectionRequestRecord {
  id: string;
  participantId: string;
  participantCode?: string;
  participantName?: string;
  universityId: string;
  universityName?: string;
  fieldName: string;
  existingValue: string;
  requestedValue: string;
  reason: string;
  requestedBy: string;
  requestedByName?: string;
  requestedAt: string;
  status: CorrectionStatus;
  reviewedBy: string | null;
  reviewedByName?: string | null;
  reviewedAt: string | null;
  adminRemarks: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  userId: string;
  userRole: string;
  universityId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  previousValue: string | null;
  updatedValue: string | null;
  reason: string | null;
  operationId: string;
  createdAt: string;
}

export interface SyncQueueRecord {
  operationId: string;
  entityType: string;
  entityId: string;
  operationType: string;
  recordVersion: number;
  baseVersion: number;
  payload: string;
  operatorId: string;
  status: SyncStatus;
  retryCount: number;
  errorDetails: string | null;
  createdAt: string;
  syncedAt: string | null;
}

export interface SyncConflictRecord {
  id: string;
  operationId: string;
  entityType: string;
  entityId: string;
  localVersion: number;
  cloudVersion: number;
  localPayload: string;
  cloudPayload: string;
  status: ConflictStatus;
  resolvedBy: string | null;
  resolvedAt: string | null;
  resolutionNotes: string | null;
  createdAt: string;
}

export interface AppSettingsMap {
  deploymentMode: DeploymentMode;
  allocationAuthority: AllocationAuthority;
  releaseBedOnCheckout: boolean;
  allowSupervisorExport: boolean;
  allowOfflineAllocationPending: boolean;
  championshipName: string;
  hostInstitution: string;
  dataRetentionDays: number;
}

export interface AdminDashboardStats {
  totalUniversities: number;
  totalParticipants: number;
  totalAthletes: number;
  totalCoachesAndStaff: number;
  totalMale: number;
  totalFemale: number;
  totalOtherGender: number;
  categoryCounts: {
    INDIAN: number;
    RECURVE: number;
    COMPOUND: number;
    overlappingAthletes: number;
  };
  checkedInCount: number;
  checkedOutCount: number;
  yetToArriveCount: number;
  totalHostelCapacity: number;
  occupiedBeds: number;
  availableBeds: number;
  totalMaterialsIssued: number;
  totalMaterialsReturned: number;
  pendingMaterialReturns: number;
  damagedOrMissingMaterials: number;
  pendingCorrectionRequests: number;
  pendingSyncOperations: number;
  openSyncConflicts: number;
  charts: {
    byUniversity: Array<{ name: string; shortName: string; count: number }>;
    byCategory: Array<{ category: string; count: number }>;
    byGender: Array<{ gender: string; count: number }>;
    hostelOccupancy: Array<{ hostelName: string; occupied: number; available: number }>;
    dailyArrivalsDepartures: Array<{ date: string; arrivals: number; departures: number }>;
    materialStatus: Array<{
      materialName: string;
      issued: number;
      returned: number;
      pending: number;
      damagedOrMissing: number;
    }>;
  };
  recentActivity: AuditLogRecord[];
}

export interface SupervisorDashboardStats {
  universityId: string;
  universityName: string;
  totalParticipants: number;
  totalAthletes: number;
  totalCoachesAndStaff: number;
  categoryCounts: {
    INDIAN: number;
    RECURVE: number;
    COMPOUND: number;
  };
  checkedInCount: number;
  checkedOutCount: number;
  pendingArrivalsCount: number;
  materialsIssued: number;
  materialsReturned: number;
  pendingMaterialReturns: number;
  pendingCorrectionRequests: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface SyncStatusSummary {
  deploymentMode: DeploymentMode;
  allocationAuthority: AllocationAuthority;
  localDbConnected: boolean;
  firebaseConnected: boolean;
  lastSuccessfulSyncAt: string | null;
  pendingCount: number;
  syncingCount: number;
  failedCount: number;
  conflictCount: number;
  syncedCount: number;
  recentQueue: SyncQueueRecord[];
  openConflicts: SyncConflictRecord[];
}
