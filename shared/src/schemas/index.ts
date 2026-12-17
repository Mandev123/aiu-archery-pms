import { z } from 'zod';
import {
  ALLOCATION_AUTHORITIES,
  ARCHERY_CATEGORIES,
  BED_OCCUPANCY_STATUSES,
  GENDERS,
  HOSTEL_TYPES,
  MATERIAL_CONDITIONS,
  MATERIAL_TRANSACTION_TYPES,
  PARTICIPANT_TYPES,
  ROOM_AVAILABILITY_STATUSES,
  UNIVERSITY_REGISTRATION_STATUSES,
  VERIFICATION_STATUSES,
} from '../constants/index.js';

export const phoneStringSchema = z
  .string()
  .trim()
  .regex(/^[+0-9][0-9\s-]{6,18}$/, 'Enter a valid phone number (7-19 characters, digits/+/spaces/-)')
  .transform((v) => v.replace(/\s+/g, ' ').trim());

export const optionalPhoneStringSchema = z
  .union([phoneStringSchema, z.literal(''), z.null(), z.undefined()])
  .transform((v) => (v ? v : null));

export const createUniversitySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9_-]+$/, 'Code must be alphanumeric with _ or -')
    .transform((v) => v.toUpperCase()),
  fullName: z.string().trim().min(3).max(200),
  shortName: z.string().trim().min(2).max(40),
  state: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  officialEmail: z.string().trim().email().max(150),
  contactNumber: phoneStringSchema,
  teamManagerName: z.string().trim().min(2).max(120),
  teamManagerContact: phoneStringSchema,
  expectedParticipants: z.coerce.number().int().min(0).max(500).default(0),
  registrationStatus: z
    .enum([
      UNIVERSITY_REGISTRATION_STATUSES.PENDING,
      UNIVERSITY_REGISTRATION_STATUSES.CONFIRMED,
      UNIVERSITY_REGISTRATION_STATUSES.COMPLETED,
    ])
    .default(UNIVERSITY_REGISTRATION_STATUSES.PENDING),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export const updateUniversitySchema = createUniversitySchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createSupervisorSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(150).transform((v) => v.toLowerCase()),
  contactNumber: phoneStringSchema,
  universityId: z.string().uuid('Valid universityId is required'),
  password: z.string().min(8).max(128).optional(),
});

export const updateSupervisorSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  contactNumber: phoneStringSchema.optional(),
  universityId: z.string().uuid().optional(),
  isActive: z.boolean().optional(),
});

const categoryEnum = z.enum([
  ARCHERY_CATEGORIES.INDIAN,
  ARCHERY_CATEGORIES.RECURVE,
  ARCHERY_CATEGORIES.COMPOUND,
]);

export const createParticipantSchema = z
  .object({
    universityId: z.string().uuid().optional(), // Supervisors have this overridden server-side
    fullName: z.string().trim().min(2).max(150),
    gender: z.enum([GENDERS.MALE, GENDERS.FEMALE, GENDERS.OTHER]),
    contactNumber: phoneStringSchema,
    emergencyContactNumber: phoneStringSchema,
    email: z
      .union([z.string().trim().email().max(150), z.literal(''), z.null(), z.undefined()])
      .transform((v) => (v ? v.toLowerCase() : null)),
    participantType: z.enum([
      PARTICIPANT_TYPES.ATHLETE,
      PARTICIPANT_TYPES.COACH,
      PARTICIPANT_TYPES.TEAM_MANAGER,
      PARTICIPANT_TYPES.SUPPORTING_STAFF,
    ]),
    categories: z.array(categoryEnum).default([]),
    remarks: z.string().trim().max(500).optional().nullable(),
    // Optional initial accommodation at registration time
    accommodation: z
      .object({
        hostelId: z.string().uuid(),
        roomId: z.string().uuid(),
        bedId: z.string().uuid().optional().nullable(),
        expectedArrivalDate: z.string().optional().nullable(),
        expectedDepartureDate: z.string().optional().nullable(),
        remarks: z.string().trim().max(300).optional().nullable(),
      })
      .optional()
      .nullable(),
    // Optional initial material issues
    initialMaterials: z
      .array(
        z.object({
          materialId: z.string().uuid(),
          quantity: z.coerce.number().int().min(1).max(20),
          condition: z
            .enum([
              MATERIAL_CONDITIONS.NEW,
              MATERIAL_CONDITIONS.GOOD,
              MATERIAL_CONDITIONS.FAIR,
            ])
            .default(MATERIAL_CONDITIONS.GOOD),
          remarks: z.string().trim().max(250).optional().nullable(),
        })
      )
      .optional()
      .default([]),
  })
  .superRefine((data, ctx) => {
    if (data.participantType === PARTICIPANT_TYPES.ATHLETE && data.categories.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['categories'],
        message: 'At least one archery category is required for athletes',
      });
    }
    if (data.participantType !== PARTICIPANT_TYPES.ATHLETE && data.categories.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['categories'],
        message: 'Archery categories apply only to athletes',
      });
    }
  });

export const updateParticipantSchema = z
  .object({
    universityId: z.string().uuid().optional(),
    fullName: z.string().trim().min(2).max(150).optional(),
    gender: z.enum([GENDERS.MALE, GENDERS.FEMALE, GENDERS.OTHER]).optional(),
    contactNumber: phoneStringSchema.optional(),
    emergencyContactNumber: phoneStringSchema.optional(),
    email: z
      .union([z.string().trim().email().max(150), z.literal(''), z.null()])
      .optional()
      .transform((v) => (v === '' ? null : v)),
    participantType: z
      .enum([
        PARTICIPANT_TYPES.ATHLETE,
        PARTICIPANT_TYPES.COACH,
        PARTICIPANT_TYPES.TEAM_MANAGER,
        PARTICIPANT_TYPES.SUPPORTING_STAFF,
      ])
      .optional(),
    categories: z.array(categoryEnum).optional(),
    verificationStatus: z
      .enum([
        VERIFICATION_STATUSES.PENDING,
        VERIFICATION_STATUSES.VERIFIED,
        VERIFICATION_STATUSES.REJECTED,
      ])
      .optional(),
    remarks: z.string().trim().max(500).optional().nullable(),
  });

export const createHostelSchema = z.object({
  name: z.string().trim().min(2).max(120),
  hostelType: z.enum([
    HOSTEL_TYPES.MALE,
    HOSTEL_TYPES.FEMALE,
    HOSTEL_TYPES.COED,
    HOSTEL_TYPES.OFFICIALS,
    HOSTEL_TYPES.INTERNATIONAL,
    HOSTEL_TYPES.OTHER,
  ]),
  supervisorName: z.string().trim().min(2).max(120),
  supervisorContact: phoneStringSchema,
  remarks: z.string().trim().max(500).optional().nullable(),
});

export const updateHostelSchema = createHostelSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createRoomSchema = z.object({
  hostelId: z.string().uuid(),
  roomNumber: z.string().trim().min(1).max(30),
  floor: z.string().trim().max(30).optional().nullable(),
  maxCapacity: z.coerce.number().int().min(1).max(2).default(2),
  availabilityStatus: z
    .enum([
      ROOM_AVAILABILITY_STATUSES.AVAILABLE,
      ROOM_AVAILABILITY_STATUSES.FULL,
      ROOM_AVAILABILITY_STATUSES.MAINTENANCE,
      ROOM_AVAILABILITY_STATUSES.RESERVED,
    ])
    .default(ROOM_AVAILABILITY_STATUSES.AVAILABLE),
  remarks: z.string().trim().max(300).optional().nullable(),
  autoGenerateBeds: z.boolean().default(true),
});

export const bulkCreateRoomsSchema = z.object({
  hostelId: z.string().uuid(),
  prefix: z.string().trim().max(15).default(''),
  startNumber: z.coerce.number().int().min(101).max(9999).default(101),
  count: z.coerce.number().int().min(1).max(500),
  floor: z.string().trim().max(30).optional().nullable(),
  maxCapacity: z.coerce.number().int().min(1).max(2).default(2),
  autoGenerateBeds: z.boolean().default(true),
});

export const updateRoomSchema = z.object({
  roomNumber: z.string().trim().min(1).max(30).optional(),
  floor: z.string().trim().max(30).optional().nullable(),
  maxCapacity: z.coerce.number().int().min(1).max(2).optional(),
  availabilityStatus: z
    .enum([
      ROOM_AVAILABILITY_STATUSES.AVAILABLE,
      ROOM_AVAILABILITY_STATUSES.FULL,
      ROOM_AVAILABILITY_STATUSES.MAINTENANCE,
      ROOM_AVAILABILITY_STATUSES.RESERVED,
    ])
    .optional(),
  remarks: z.string().trim().max(300).optional().nullable(),
});

export const updateBedSchema = z.object({
  occupancyStatus: z.enum([
    BED_OCCUPANCY_STATUSES.AVAILABLE,
    BED_OCCUPANCY_STATUSES.OCCUPIED,
    BED_OCCUPANCY_STATUSES.RESERVED,
    BED_OCCUPANCY_STATUSES.UNAVAILABLE,
  ]),
});

export const allocateAccommodationSchema = z.object({
  participantId: z.string().uuid(),
  hostelId: z.string().uuid(),
  roomId: z.string().uuid(),
  bedId: z.string().uuid().optional().nullable(),
  expectedArrivalDate: z.string().optional().nullable(),
  expectedDepartureDate: z.string().optional().nullable(),
  remarks: z.string().trim().max(300).optional().nullable(),
});

export const checkInSchema = z.object({
  participantId: z.string().uuid(),
  eventTimestamp: z.string().datetime().optional(), // For offline capture; server uses current UTC when omitted
  remarks: z.string().trim().max(400).optional().nullable(),
});

export const checkOutSchema = z.object({
  participantId: z.string().uuid(),
  eventTimestamp: z.string().datetime().optional(),
  remarks: z.string().trim().max(400).optional().nullable(),
  overridePendingMaterials: z.boolean().default(false),
  exceptionReason: z.string().trim().max(400).optional().nullable(),
  materialReturns: z
    .array(
      z.object({
        materialId: z.string().uuid(),
        quantity: z.coerce.number().int().min(1).max(50),
        condition: z.enum([
          MATERIAL_CONDITIONS.GOOD,
          MATERIAL_CONDITIONS.FAIR,
          MATERIAL_CONDITIONS.DAMAGED,
          MATERIAL_CONDITIONS.MISSING,
        ]),
        remarks: z.string().trim().max(250).optional().nullable(),
      })
    )
    .optional()
    .default([]),
});

export const createMaterialSchema = z.object({
  name: z.string().trim().min(2).max(100),
  initialStock: z.coerce.number().int().min(0).max(100000).default(0),
});

export const createMaterialTransactionSchema = z.object({
  participantId: z.string().uuid().optional().nullable(),
  materialId: z.string().uuid(),
  transactionType: z.enum([
    MATERIAL_TRANSACTION_TYPES.STOCK_ADDITION,
    MATERIAL_TRANSACTION_TYPES.ISSUE,
    MATERIAL_TRANSACTION_TYPES.RETURN,
    MATERIAL_TRANSACTION_TYPES.DAMAGE,
    MATERIAL_TRANSACTION_TYPES.MISSING,
    MATERIAL_TRANSACTION_TYPES.ADJUSTMENT,
  ]),
  quantity: z.coerce.number().int().min(1).max(10000),
  condition: z.enum([
    MATERIAL_CONDITIONS.NEW,
    MATERIAL_CONDITIONS.GOOD,
    MATERIAL_CONDITIONS.FAIR,
    MATERIAL_CONDITIONS.DAMAGED,
    MATERIAL_CONDITIONS.MISSING,
  ]),
  eventTimestamp: z.string().datetime().optional(),
  remarks: z.string().trim().max(400).optional().nullable(),
});

export const ALLOWED_CORRECTION_FIELDS = [
  'fullName',
  'gender',
  'contactNumber',
  'emergencyContactNumber',
  'email',
  'participantType',
  'categories',
  'remarks',
] as const;

export const createCorrectionRequestSchema = z.object({
  participantId: z.string().uuid(),
  fieldName: z.enum(ALLOWED_CORRECTION_FIELDS),
  requestedValue: z.string().trim().min(1).max(500),
  reason: z.string().trim().min(5).max(500),
});

export const reviewCorrectionRequestSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  adminRemarks: z.string().trim().max(500).optional().nullable(),
});

export const resolveConflictSchema = z.object({
  resolution: z.enum(['RESOLVED_LOCAL', 'RESOLVED_CLOUD', 'RESOLVED_MERGED']),
  mergedPayload: z.record(z.unknown()).optional(),
  resolutionNotes: z.string().trim().min(3).max(500),
});

export const updateSettingsSchema = z.object({
  allocationAuthority: z
    .enum([ALLOCATION_AUTHORITIES.LOCAL_CAMPUS, ALLOCATION_AUTHORITIES.CLOUD])
    .optional(),
  releaseBedOnCheckout: z.boolean().optional(),
  allowSupervisorExport: z.boolean().optional(),
  allowOfflineAllocationPending: z.boolean().optional(),
  championshipName: z.string().trim().min(3).max(200).optional(),
  hostInstitution: z.string().trim().min(2).max(150).optional(),
  dataRetentionDays: z.coerce.number().int().min(30).max(3650).optional(),
});
