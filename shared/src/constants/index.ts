export const ROLES = {
  ADMIN: 'ADMIN',
  SUPERVISOR: 'SUPERVISOR',
} as const;
export type UserRole = (typeof ROLES)[keyof typeof ROLES];

export const PARTICIPANT_TYPES = {
  ATHLETE: 'ATHLETE',
  COACH: 'COACH',
  TEAM_MANAGER: 'TEAM_MANAGER',
  SUPPORTING_STAFF: 'SUPPORTING_STAFF',
} as const;
export type ParticipantType = (typeof PARTICIPANT_TYPES)[keyof typeof PARTICIPANT_TYPES];

export const GENDERS = {
  MALE: 'MALE',
  FEMALE: 'FEMALE',
  OTHER: 'OTHER',
} as const;
export type Gender = (typeof GENDERS)[keyof typeof GENDERS];

export const ARCHERY_CATEGORIES = {
  INDIAN: 'INDIAN',
  RECURVE: 'RECURVE',
  COMPOUND: 'COMPOUND',
} as const;
export type ArcheryCategoryCode = (typeof ARCHERY_CATEGORIES)[keyof typeof ARCHERY_CATEGORIES];

export const VERIFICATION_STATUSES = {
  PENDING: 'PENDING',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
} as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[keyof typeof VERIFICATION_STATUSES];

export const HOSTEL_TYPES = {
  MALE: 'MALE',
  FEMALE: 'FEMALE',
  COED: 'COED',
  OFFICIALS: 'OFFICIALS',
  INTERNATIONAL: 'INTERNATIONAL',
  OTHER: 'OTHER',
} as const;
export type HostelType = (typeof HOSTEL_TYPES)[keyof typeof HOSTEL_TYPES];

export const ROOM_AVAILABILITY_STATUSES = {
  AVAILABLE: 'AVAILABLE',
  FULL: 'FULL',
  MAINTENANCE: 'MAINTENANCE',
  RESERVED: 'RESERVED',
} as const;
export type RoomAvailabilityStatus =
  (typeof ROOM_AVAILABILITY_STATUSES)[keyof typeof ROOM_AVAILABILITY_STATUSES];

export const BED_OCCUPANCY_STATUSES = {
  AVAILABLE: 'AVAILABLE',
  OCCUPIED: 'OCCUPIED',
  RESERVED: 'RESERVED',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type BedOccupancyStatus =
  (typeof BED_OCCUPANCY_STATUSES)[keyof typeof BED_OCCUPANCY_STATUSES];

export const ALLOCATION_STATUSES = {
  ALLOCATED: 'ALLOCATED',
  PENDING_CONFIRMATION: 'PENDING_CONFIRMATION',
  RELEASED: 'RELEASED',
  CANCELLED: 'CANCELLED',
} as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[keyof typeof ALLOCATION_STATUSES];

export const STAY_STATUSES = {
  NOT_CHECKED_IN: 'NOT_CHECKED_IN',
  CHECKED_IN: 'CHECKED_IN',
  CHECKED_OUT: 'CHECKED_OUT',
} as const;
export type StayStatus = (typeof STAY_STATUSES)[keyof typeof STAY_STATUSES];

export const MATERIAL_STATUSES = {
  NOT_ISSUED: 'NOT_ISSUED',
  ISSUED: 'ISSUED',
  PARTIALLY_RETURNED: 'PARTIALLY_RETURNED',
  RETURNED: 'RETURNED',
  DAMAGED: 'DAMAGED',
  MISSING: 'MISSING',
} as const;
export type MaterialStatus = (typeof MATERIAL_STATUSES)[keyof typeof MATERIAL_STATUSES];

export const MATERIAL_TRANSACTION_TYPES = {
  STOCK_ADDITION: 'STOCK_ADDITION',
  ISSUE: 'ISSUE',
  RETURN: 'RETURN',
  DAMAGE: 'DAMAGE',
  MISSING: 'MISSING',
  ADJUSTMENT: 'ADJUSTMENT',
} as const;
export type MaterialTransactionType =
  (typeof MATERIAL_TRANSACTION_TYPES)[keyof typeof MATERIAL_TRANSACTION_TYPES];

export const MATERIAL_CONDITIONS = {
  NEW: 'NEW',
  GOOD: 'GOOD',
  FAIR: 'FAIR',
  DAMAGED: 'DAMAGED',
  MISSING: 'MISSING',
} as const;
export type MaterialCondition = (typeof MATERIAL_CONDITIONS)[keyof typeof MATERIAL_CONDITIONS];

export const CORRECTION_STATUSES = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type CorrectionStatus = (typeof CORRECTION_STATUSES)[keyof typeof CORRECTION_STATUSES];

export const SYNC_STATUSES = {
  PENDING: 'PENDING',
  SYNCING: 'SYNCING',
  SYNCED: 'SYNCED',
  FAILED: 'FAILED',
  CONFLICT: 'CONFLICT',
} as const;
export type SyncStatus = (typeof SYNC_STATUSES)[keyof typeof SYNC_STATUSES];

export const CONFLICT_STATUSES = {
  OPEN: 'OPEN',
  RESOLVED_LOCAL: 'RESOLVED_LOCAL',
  RESOLVED_CLOUD: 'RESOLVED_CLOUD',
  RESOLVED_MERGED: 'RESOLVED_MERGED',
} as const;
export type ConflictStatus = (typeof CONFLICT_STATUSES)[keyof typeof CONFLICT_STATUSES];

export const DEPLOYMENT_MODES = {
  LOCAL: 'local',
  CLOUD: 'cloud',
  HYBRID: 'hybrid',
} as const;
export type DeploymentMode = (typeof DEPLOYMENT_MODES)[keyof typeof DEPLOYMENT_MODES];

export const ALLOCATION_AUTHORITIES = {
  LOCAL_CAMPUS: 'LOCAL_CAMPUS',
  CLOUD: 'CLOUD',
} as const;
export type AllocationAuthority =
  (typeof ALLOCATION_AUTHORITIES)[keyof typeof ALLOCATION_AUTHORITIES];

export const UNIVERSITY_REGISTRATION_STATUSES = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  COMPLETED: 'COMPLETED',
} as const;
export type UniversityRegistrationStatus =
  (typeof UNIVERSITY_REGISTRATION_STATUSES)[keyof typeof UNIVERSITY_REGISTRATION_STATUSES];

export const DEFAULT_MATERIAL_TYPES = [
  'Mattress',
  'Pillow',
  'Pillow cover',
  'Bedsheet',
] as const;

export const APP_TIMEZONE = 'Asia/Kolkata';

export const DESIGN_TOKENS = {
  PRIMARY: '#0F172A',
  ACCENT: '#F97316',
  BACKGROUND: '#F8FAFC',
  SUCCESS: '#16A34A',
  WARNING: '#F59E0B',
  ERROR: '#DC2626',
} as const;
