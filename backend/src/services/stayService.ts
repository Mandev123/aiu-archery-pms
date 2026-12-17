import { v4 as uuidv4 } from 'uuid';
import {
  MATERIAL_CONDITIONS,
  MATERIAL_TRANSACTION_TYPES,
  ROLES,
  STAY_STATUSES,
  type AuthUser,
  type StayRecord,
} from '@aiu-pms/shared';
import type { IRepositories } from '../repositories/interfaces.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { releaseAllocationInternal } from './accommodationService.js';
import { recordMaterialTransactionTx } from './materialService.js';

export async function recordCheckInTx(
  repos: IRepositories,
  input: { participantId: string; eventTimestamp?: string; remarks?: string | null },
  actor: AuthUser
): Promise<StayRecord> {
  const now = new Date().toISOString();
  const participant = await repos.participants.findById(input.participantId);
  if (!participant) throw new NotFoundError('Participant not found');

  if (actor.role === ROLES.SUPERVISOR && participant.universityId !== actor.universityId) {
    throw new ForbiddenError('Supervisors cannot check in participants from another university');
  }

  const existing = await repos.stays.findByParticipant(participant.id);
  if (existing?.status === STAY_STATUSES.CHECKED_IN) {
    throw new ConflictError('Participant is already checked in', 'DUPLICATE_CHECK_IN');
  }
  if (existing?.status === STAY_STATUSES.CHECKED_OUT) {
    throw new ConflictError('Participant has already checked out', 'ALREADY_CHECKED_OUT');
  }

  const allocation = await repos.allocations.findActiveByParticipant(participant.id);
  const saved = await repos.stays.upsert({
    id: existing?.id ?? uuidv4(),
    participantId: participant.id,
    allocationId: allocation?.id ?? null,
    checkInAt: input.eventTimestamp ?? now,
    checkInRecordedAt: now,
    checkInBy: actor.id,
    checkInRemarks: input.remarks ?? null,
    checkOutAt: null,
    checkOutRecordedAt: null,
    checkOutBy: null,
    checkOutRemarks: null,
    status: STAY_STATUSES.CHECKED_IN,
    exceptionReason: null,
    exceptionApprovedBy: null,
    version: existing ? existing.version + 1 : 1,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: participant.universityId,
    action: 'PARTICIPANT_CHECK_IN',
    entityType: 'stay_record',
    entityId: saved.id,
    previousValue: existing,
    updatedValue: saved,
    reason: input.remarks ?? null,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: 'stay_records',
    entityId: saved.id,
    operationType: 'CHECK_IN',
    recordVersion: saved.version,
    baseVersion: existing?.version ?? 0,
    payload: saved as unknown as Record<string, unknown>,
    operatorId: actor.id,
  });

  return saved;
}

export async function recordCheckOutTx(
  repos: IRepositories,
  input: {
    participantId: string;
    eventTimestamp?: string;
    remarks?: string | null;
    overridePendingMaterials?: boolean;
    exceptionReason?: string | null;
    materialReturns?: Array<{
      materialId: string;
      quantity: number;
      condition: 'GOOD' | 'FAIR' | 'DAMAGED' | 'MISSING';
      remarks?: string | null;
    }>;
  },
  actor: AuthUser
): Promise<StayRecord> {
  const now = new Date().toISOString();
  const participant = await repos.participants.findById(input.participantId);
  if (!participant) throw new NotFoundError('Participant not found');

  if (actor.role === ROLES.SUPERVISOR && participant.universityId !== actor.universityId) {
    throw new ForbiddenError('Supervisors cannot check out participants from another university');
  }

  const existing = await repos.stays.findByParticipant(participant.id);
  if (!existing || existing.status === STAY_STATUSES.NOT_CHECKED_IN) {
    throw new BadRequestError('Participant must check in before checking out', 'NOT_CHECKED_IN');
  }
  if (existing.status === STAY_STATUSES.CHECKED_OUT) {
    throw new ConflictError('Participant has already checked out', 'DUPLICATE_CHECK_OUT');
  }

  // Process any material returns submitted as part of checkout
  if (input.materialReturns && input.materialReturns.length > 0) {
    for (const ret of input.materialReturns) {
      const txType =
        ret.condition === MATERIAL_CONDITIONS.DAMAGED
          ? MATERIAL_TRANSACTION_TYPES.DAMAGE
          : ret.condition === MATERIAL_CONDITIONS.MISSING
            ? MATERIAL_TRANSACTION_TYPES.MISSING
            : MATERIAL_TRANSACTION_TYPES.RETURN;
      await recordMaterialTransactionTx(
        repos,
        {
          participantId: participant.id,
          materialId: ret.materialId,
          transactionType: txType,
          quantity: ret.quantity,
          condition: ret.condition,
          eventTimestamp: input.eventTimestamp,
          remarks: ret.remarks ?? 'Returned during checkout',
        },
        actor
      );
    }
  }

  // Check remaining outstanding materials
  const matSummary = await repos.materials.getParticipantMaterialSummary(participant.id);
  if (matSummary.totalPending > 0) {
    if (!input.overridePendingMaterials) {
      throw new ConflictError(
        `Participant has ${matSummary.totalPending} pending material item(s) to return before checkout`,
        'PENDING_MATERIAL_RETURNS',
        { pendingItems: matSummary.items.filter((i) => i.outstanding > 0) }
      );
    }
    if (actor.role !== ROLES.ADMIN) {
      throw new ForbiddenError(
        'Only an administrator can approve checkout with pending material returns'
      );
    }
    if (!input.exceptionReason || input.exceptionReason.trim().length < 3) {
      throw new BadRequestError('A mandatory reason is required to approve a checkout exception');
    }
  }

  const saved = await repos.stays.upsert({
    ...existing,
    checkOutAt: input.eventTimestamp ?? now,
    checkOutRecordedAt: now,
    checkOutBy: actor.id,
    checkOutRemarks: input.remarks ?? null,
    status: STAY_STATUSES.CHECKED_OUT,
    exceptionReason: input.overridePendingMaterials ? (input.exceptionReason ?? null) : null,
    exceptionApprovedBy: input.overridePendingMaterials ? actor.id : null,
    updatedAt: now,
  });

  // Release accommodation according to administrative policy
  const settings = await repos.settings.getAll();
  if (settings.releaseBedOnCheckout) {
    const activeAlloc = await repos.allocations.findActiveByParticipant(participant.id);
    if (activeAlloc) {
      await releaseAllocationInternal(
        repos,
        activeAlloc,
        actor,
        'Released automatically on participant check-out',
        now
      );
    }
  }

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: participant.universityId,
    action: 'PARTICIPANT_CHECK_OUT',
    entityType: 'stay_record',
    entityId: saved.id,
    previousValue: existing,
    updatedValue: saved,
    reason: input.exceptionReason ?? input.remarks ?? null,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: 'stay_records',
    entityId: saved.id,
    operationType: 'CHECK_OUT',
    recordVersion: saved.version,
    baseVersion: existing.version,
    payload: saved as unknown as Record<string, unknown>,
    operatorId: actor.id,
  });

  return saved;
}
