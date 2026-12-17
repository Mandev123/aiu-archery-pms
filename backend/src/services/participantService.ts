import { v4 as uuidv4 } from 'uuid';
import {
  ARCHERY_CATEGORIES,
  CORRECTION_STATUSES,
  MATERIAL_TRANSACTION_TYPES,
  PARTICIPANT_TYPES,
  ROLES,
  SYNC_STATUSES,
  VERIFICATION_STATUSES,
  generateParticipantCode,
  updateParticipantSchema,
  type ArcheryCategoryCode,
  type AuthUser,
  type CorrectionRequestRecord,
  type Gender,
  type ParticipantRecord,
  type ParticipantType,
  type VerificationStatus,
} from '@aiu-pms/shared';
import type { IRepositories } from '../repositories/interfaces.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { allocateAccommodationTx, releaseAllocationInternal } from './accommodationService.js';
import { recordMaterialTransactionTx } from './materialService.js';

export interface RegisterParticipantInput {
  universityId?: string;
  fullName: string;
  gender: Gender;
  contactNumber: string;
  emergencyContactNumber: string;
  email?: string | null;
  participantType: ParticipantType;
  categories: ArcheryCategoryCode[];
  remarks?: string | null;
  accommodation?: {
    hostelId: string;
    roomId: string;
    bedId?: string | null;
    expectedArrivalDate?: string | null;
    expectedDepartureDate?: string | null;
    remarks?: string | null;
  } | null;
  initialMaterials?: Array<{
    materialId: string;
    quantity: number;
    condition: 'NEW' | 'GOOD' | 'FAIR';
    remarks?: string | null;
  }>;
}

export async function registerParticipantTx(
  repos: IRepositories,
  input: RegisterParticipantInput,
  actor: AuthUser
): Promise<ParticipantRecord> {
  const now = new Date().toISOString();
  const effectiveUniversityId =
    actor.role === ROLES.SUPERVISOR ? actor.universityId : input.universityId;

  if (!effectiveUniversityId) {
    throw new BadRequestError('University is required for participant registration');
  }
  if (
    actor.role === ROLES.SUPERVISOR &&
    input.universityId &&
    input.universityId !== actor.universityId
  ) {
    throw new ForbiddenError('Supervisors can only register participants for their assigned university');
  }

  const university = await repos.universities.findById(effectiveUniversityId);
  if (!university || !university.isActive) {
    throw new BadRequestError('Selected university is invalid or inactive');
  }

  // Enforce athlete category rules
  const categories =
    input.participantType === PARTICIPANT_TYPES.ATHLETE ? Array.from(new Set(input.categories)) : [];
  if (input.participantType === PARTICIPANT_TYPES.ATHLETE && categories.length === 0) {
    throw new BadRequestError('At least one archery category is required for athletes');
  }

  // Check potential duplicate participant
  const duplicate = await repos.participants.findPotentialDuplicate({
    universityId: effectiveUniversityId,
    fullName: input.fullName,
    contactNumber: input.contactNumber,
  });
  if (duplicate) {
    throw new ConflictError(
      `Possible duplicate participant: ${duplicate.fullName} (${duplicate.participantCode}) is already registered for ${university.shortName}`,
      'DUPLICATE_PARTICIPANT',
      { existingParticipantId: duplicate.id, existingCode: duplicate.participantCode }
    );
  }

  // Generate collision-safe code
  let participantCode = generateParticipantCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existingCode = await repos.participants.findByCode(participantCode);
    if (!existingCode) break;
    participantCode = generateParticipantCode();
  }

  const participantId = uuidv4();
  const created = await repos.participants.create(
    {
      id: participantId,
      participantCode,
      universityId: effectiveUniversityId,
      fullName: input.fullName.trim(),
      gender: input.gender,
      contactNumber: input.contactNumber.trim(),
      emergencyContactNumber: input.emergencyContactNumber.trim(),
      email: input.email ?? null,
      participantType: input.participantType,
      remarks: input.remarks ?? null,
      categories,
      registeredBy: actor.id,
      registeredByRole: actor.role,
      lastModifiedBy: actor.id,
      verificationStatus: VERIFICATION_STATUSES.PENDING,
      isLocked: true, // Locked against supervisor editing immediately after submission
      syncStatus: SYNC_STATUSES.PENDING,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    categories
  );

  if (input.accommodation) {
    await allocateAccommodationTx(
      repos,
      {
        participantId: created.id,
        hostelId: input.accommodation.hostelId,
        roomId: input.accommodation.roomId,
        bedId: input.accommodation.bedId ?? null,
        expectedArrivalDate: input.accommodation.expectedArrivalDate ?? null,
        expectedDepartureDate: input.accommodation.expectedDepartureDate ?? null,
        remarks: input.accommodation.remarks ?? null,
      },
      actor
    );
  }

  if (input.initialMaterials && input.initialMaterials.length > 0) {
    for (const item of input.initialMaterials) {
      await recordMaterialTransactionTx(
        repos,
        {
          participantId: created.id,
          materialId: item.materialId,
          transactionType: MATERIAL_TRANSACTION_TYPES.ISSUE,
          quantity: item.quantity,
          condition: item.condition,
          remarks: item.remarks ?? 'Issued during registration',
        },
        actor
      );
    }
  }

  const finalRecord = await repos.participants.findById(created.id);
  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: effectiveUniversityId,
    action: 'PARTICIPANT_CREATED',
    entityType: 'participant',
    entityId: created.id,
    previousValue: null,
    updatedValue: finalRecord ?? created,
    reason: null,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: 'participants',
    entityId: created.id,
    operationType: 'CREATE',
    recordVersion: 1,
    baseVersion: 0,
    payload: (finalRecord ?? created) as unknown as Record<string, unknown>,
    operatorId: actor.id,
  });

  return finalRecord ?? created;
}

export async function updateParticipantTx(
  repos: IRepositories,
  participantId: string,
  patch: {
    universityId?: string;
    fullName?: string;
    gender?: Gender;
    contactNumber?: string;
    emergencyContactNumber?: string;
    email?: string | null;
    participantType?: ParticipantType;
    categories?: ArcheryCategoryCode[];
    verificationStatus?: VerificationStatus;
    remarks?: string | null;
  },
  actor: AuthUser,
  reason = 'Admin edit'
): Promise<ParticipantRecord> {
  if (actor.role !== ROLES.ADMIN) {
    throw new ForbiddenError('Only administrators can edit submitted participant records');
  }
  const existing = await repos.participants.findById(participantId);
  if (!existing) throw new NotFoundError('Participant not found');

  const nextType = patch.participantType ?? existing.participantType;
  let nextCategories = patch.categories ?? existing.categories;
  if (nextType !== PARTICIPANT_TYPES.ATHLETE) {
    nextCategories = [];
  } else if (nextCategories.length === 0) {
    throw new BadRequestError('Athletes must have at least one archery category');
  }

  const now = new Date().toISOString();
  const updated = await repos.participants.update(
    participantId,
    {
      ...patch,
      lastModifiedBy: actor.id,
      updatedAt: now,
    },
    nextCategories
  );

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: updated.universityId,
    action: 'PARTICIPANT_UPDATED',
    entityType: 'participant',
    entityId: updated.id,
    previousValue: existing,
    updatedValue: updated,
    reason,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: 'participants',
    entityId: updated.id,
    operationType: 'UPDATE',
    recordVersion: updated.version,
    baseVersion: existing.version,
    payload: updated as unknown as Record<string, unknown>,
    operatorId: actor.id,
  });

  return updated;
}

export async function archiveParticipantTx(
  repos: IRepositories,
  participantId: string,
  actor: AuthUser,
  reason = 'Archived by administrator'
): Promise<void> {
  if (actor.role !== ROLES.ADMIN) {
    throw new ForbiddenError('Only administrators can archive or delete participant records');
  }
  const existing = await repos.participants.findById(participantId);
  if (!existing) throw new NotFoundError('Participant not found');

  const now = new Date().toISOString();
  const activeAlloc = await repos.allocations.findActiveByParticipant(participantId);
  if (activeAlloc) {
    await releaseAllocationInternal(repos, activeAlloc, actor, 'Released on participant archival', now);
  }

  await repos.participants.softDelete(participantId, actor.id, now);

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: existing.universityId,
    action: 'PARTICIPANT_ARCHIVED',
    entityType: 'participant',
    entityId: existing.id,
    previousValue: existing,
    updatedValue: { deletedAt: now },
    reason,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: 'participants',
    entityId: existing.id,
    operationType: 'ARCHIVE',
    recordVersion: existing.version + 1,
    baseVersion: existing.version,
    payload: { id: existing.id, deletedAt: now },
    operatorId: actor.id,
  });
}

export async function reviewCorrectionRequestTx(
  repos: IRepositories,
  requestId: string,
  decision: 'APPROVED' | 'REJECTED',
  adminRemarks: string | null | undefined,
  actor: AuthUser
): Promise<CorrectionRequestRecord> {
  if (actor.role !== ROLES.ADMIN) {
    throw new ForbiddenError('Only administrators can review correction requests');
  }
  const reqRecord = await repos.corrections.findById(requestId);
  if (!reqRecord) throw new NotFoundError('Correction request not found');
  if (reqRecord.status !== CORRECTION_STATUSES.PENDING) {
    throw new ConflictError('Correction request has already been reviewed');
  }

  const now = new Date().toISOString();
  if (decision === CORRECTION_STATUSES.APPROVED) {
    const patch: Parameters<typeof updateParticipantTx>[2] = {};
    const field = reqRecord.fieldName;
    const val = reqRecord.requestedValue;
    if (field === 'fullName') patch.fullName = val;
    else if (field === 'gender') patch.gender = val as Gender;
    else if (field === 'contactNumber') patch.contactNumber = val;
    else if (field === 'emergencyContactNumber') patch.emergencyContactNumber = val;
    else if (field === 'email') patch.email = val || null;
    else if (field === 'participantType') patch.participantType = val as ParticipantType;
    else if (field === 'remarks') patch.remarks = val;
    else if (field === 'categories') {
      const codes = val
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((s): s is ArcheryCategoryCode =>
          Object.values(ARCHERY_CATEGORIES).includes(s as ArcheryCategoryCode)
        );
      if (codes.length === 0) {
        throw new BadRequestError('Invalid categories in correction request');
      }
      patch.categories = codes;
    }

    const validated = updateParticipantSchema.safeParse(patch);
    if (!validated.success) {
      throw new BadRequestError(
        validated.error.errors[0]?.message ?? 'Correction value failed participant validation'
      );
    }

    await updateParticipantTx(
      repos,
      reqRecord.participantId,
      validated.data,
      actor,
      `Correction approved (${reqRecord.id}): ${reqRecord.reason}`
    );
  }

  const updated = await repos.corrections.update(requestId, {
    status: decision,
    reviewedBy: actor.id,
    reviewedAt: now,
    adminRemarks: adminRemarks ?? null,
    updatedAt: now,
  });

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: reqRecord.universityId,
    action: decision === 'APPROVED' ? 'CORRECTION_APPROVED' : 'CORRECTION_REJECTED',
    entityType: 'correction_request',
    entityId: reqRecord.id,
    previousValue: reqRecord,
    updatedValue: updated,
    reason: adminRemarks ?? reqRecord.reason,
    operationId: opId,
  });

  return updated;
}
