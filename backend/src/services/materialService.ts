import { v4 as uuidv4 } from 'uuid';
import {
  MATERIAL_CONDITIONS,
  MATERIAL_TRANSACTION_TYPES,
  ROLES,
  type AuthUser,
  type MaterialCondition,
  type MaterialTransactionRecord,
  type MaterialTransactionType,
} from '@aiu-pms/shared';
import type { IRepositories } from '../repositories/interfaces.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';

export interface MaterialTxInput {
  participantId?: string | null;
  materialId: string;
  transactionType: MaterialTransactionType;
  quantity: number;
  condition: MaterialCondition;
  eventTimestamp?: string;
  remarks?: string | null;
}

export async function recordMaterialTransactionTx(
  repos: IRepositories,
  input: MaterialTxInput,
  actor: AuthUser
): Promise<MaterialTransactionRecord> {
  const now = new Date().toISOString();
  const txTime = input.eventTimestamp ?? now;

  if (
    actor.role === ROLES.SUPERVISOR &&
    (input.transactionType === MATERIAL_TRANSACTION_TYPES.STOCK_ADDITION ||
      input.transactionType === MATERIAL_TRANSACTION_TYPES.ADJUSTMENT)
  ) {
    throw new ForbiddenError('Only administrators can add stock or make inventory adjustments');
  }

  const material = await repos.materials.findById(input.materialId);
  if (!material || !material.isActive) {
    throw new NotFoundError('Material not found or inactive');
  }

  let participantUniversityId: string | null = null;
  if (input.transactionType !== MATERIAL_TRANSACTION_TYPES.STOCK_ADDITION && input.transactionType !== MATERIAL_TRANSACTION_TYPES.ADJUSTMENT) {
    if (!input.participantId) {
      throw new BadRequestError('participantId is required for issue/return/damage/missing transactions');
    }
    const participant = await repos.participants.findById(input.participantId);
    if (!participant) throw new NotFoundError('Participant not found');
    if (actor.role === ROLES.SUPERVISOR && participant.universityId !== actor.universityId) {
      throw new ForbiddenError('Cannot record material transactions for another university participant');
    }
    participantUniversityId = participant.universityId;
  }

  let nextTotal = material.totalStock;
  let nextAvailable = material.availableStock;
  let nextIssued = material.issuedQuantity;
  let nextReturned = material.returnedQuantity;
  let nextDamaged = material.damagedQuantity;
  let nextMissing = material.missingQuantity;

  if (input.transactionType === MATERIAL_TRANSACTION_TYPES.STOCK_ADDITION) {
    nextTotal += input.quantity;
    nextAvailable += input.quantity;
  } else if (input.transactionType === MATERIAL_TRANSACTION_TYPES.ISSUE) {
    if (material.availableStock < input.quantity) {
      throw new ConflictError(
        `Insufficient stock for ${material.name}: available ${material.availableStock}, requested ${input.quantity}`,
        'INSUFFICIENT_STOCK'
      );
    }
    nextAvailable -= input.quantity;
    nextIssued += input.quantity;
  } else if (
    input.transactionType === MATERIAL_TRANSACTION_TYPES.RETURN ||
    input.transactionType === MATERIAL_TRANSACTION_TYPES.DAMAGE ||
    input.transactionType === MATERIAL_TRANSACTION_TYPES.MISSING
  ) {
    const summary = await repos.materials.getParticipantMaterialSummary(input.participantId!);
    const item = summary.items.find((i) => i.materialId === material.id);
    const outstanding = item?.outstanding ?? 0;
    if (input.quantity > outstanding) {
      throw new ConflictError(
        `Cannot process ${input.quantity} ${material.name}; participant only has ${outstanding} outstanding`,
        'EXCEEDS_OUTSTANDING_QUANTITY'
      );
    }

    if (
      input.transactionType === MATERIAL_TRANSACTION_TYPES.RETURN &&
      input.condition !== MATERIAL_CONDITIONS.DAMAGED &&
      input.condition !== MATERIAL_CONDITIONS.MISSING
    ) {
      nextReturned += input.quantity;
      nextAvailable += input.quantity;
    } else if (
      input.transactionType === MATERIAL_TRANSACTION_TYPES.DAMAGE ||
      input.condition === MATERIAL_CONDITIONS.DAMAGED
    ) {
      nextDamaged += input.quantity;
    } else {
      nextMissing += input.quantity;
    }
  } else if (input.transactionType === MATERIAL_TRANSACTION_TYPES.ADJUSTMENT) {
    if (input.condition === MATERIAL_CONDITIONS.DAMAGED || input.condition === MATERIAL_CONDITIONS.MISSING) {
      if (material.availableStock < input.quantity) {
        throw new ConflictError('Adjustment exceeds available stock', 'INSUFFICIENT_STOCK');
      }
      nextAvailable -= input.quantity;
      if (input.condition === MATERIAL_CONDITIONS.DAMAGED) nextDamaged += input.quantity;
      else nextMissing += input.quantity;
    } else {
      nextTotal += input.quantity;
      nextAvailable += input.quantity;
    }
  }

  const prevMaterial = { ...material };
  const updatedMaterial = await repos.materials.update(material.id, {
    totalStock: nextTotal,
    availableStock: nextAvailable,
    issuedQuantity: nextIssued,
    returnedQuantity: nextReturned,
    damagedQuantity: nextDamaged,
    missingQuantity: nextMissing,
    updatedAt: now,
  });

  const txRecord = await repos.materialTransactions.create({
    id: uuidv4(),
    participantId: input.participantId ?? null,
    materialId: material.id,
    transactionType: input.transactionType,
    quantity: input.quantity,
    condition: input.condition,
    transactionAt: txTime,
    recordedAt: now,
    performedBy: actor.id,
    remarks: input.remarks ?? null,
    version: 1,
    createdAt: now,
  });

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: participantUniversityId,
    action: `MATERIAL_${input.transactionType}`,
    entityType: 'material_transaction',
    entityId: txRecord.id,
    previousValue: { availableStock: prevMaterial.availableStock },
    updatedValue: { transaction: txRecord, availableStock: updatedMaterial.availableStock },
    reason: input.remarks ?? null,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: 'material_transactions',
    entityId: txRecord.id,
    operationType: 'CREATE',
    recordVersion: 1,
    baseVersion: 0,
    payload: { transaction: txRecord, material: updatedMaterial },
    operatorId: actor.id,
  });

  return txRecord;
}
