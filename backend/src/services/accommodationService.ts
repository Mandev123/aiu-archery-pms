import { v4 as uuidv4 } from 'uuid';
import {
  ALLOCATION_AUTHORITIES,
  ALLOCATION_STATUSES,
  BED_OCCUPANCY_STATUSES,
  DEPLOYMENT_MODES,
  ROLES,
  ROOM_AVAILABILITY_STATUSES,
  type AccommodationAllocationView,
  type AuthUser,
} from '@aiu-pms/shared';
import type { IRepositories } from '../repositories/interfaces.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';

export interface AllocateInput {
  participantId: string;
  hostelId: string;
  roomId: string;
  bedId?: string | null;
  expectedArrivalDate?: string | null;
  expectedDepartureDate?: string | null;
  remarks?: string | null;
}

export async function allocateAccommodationTx(
  repos: IRepositories,
  input: AllocateInput,
  actor: AuthUser,
  options?: { allowPendingAuthority?: boolean; authorityReachable?: boolean }
): Promise<AccommodationAllocationView> {
  const now = new Date().toISOString();
  const participant = await repos.participants.findById(input.participantId);
  if (!participant) throw new NotFoundError('Participant not found');

  if (actor.role === ROLES.SUPERVISOR && participant.universityId !== actor.universityId) {
    throw new ForbiddenError('Cannot allocate accommodation for another university participant');
  }

  const existingActive = await repos.allocations.findActiveByParticipant(input.participantId);
  if (existingActive && actor.role === ROLES.SUPERVISOR) {
    throw new ForbiddenError(
      'Supervisors cannot modify previously submitted accommodation records'
    );
  }

  const hostel = await repos.hostels.findById(input.hostelId);
  if (!hostel || !hostel.isActive) {
    throw new BadRequestError('Selected hostel is not active or does not exist');
  }

  const room = await repos.rooms.findById(input.roomId);
  if (!room || room.hostelId !== hostel.id) {
    throw new BadRequestError('Selected room does not belong to the selected hostel');
  }
  if (room.availabilityStatus === ROOM_AVAILABILITY_STATUSES.MAINTENANCE) {
    throw new ConflictError('Selected room is under maintenance');
  }

  // If moving within the same room, capacity is unchanged; otherwise verify room capacity
  const movingToDifferentRoom = !existingActive || existingActive.roomId !== room.id;
  if (movingToDifferentRoom && room.occupiedCapacity >= room.maxCapacity) {
    throw new ConflictError('Selected room has reached maximum capacity', 'ROOM_FULL');
  }

  let selectedBedId: string | null = input.bedId ?? null;
  if (selectedBedId) {
    const bed = await repos.beds.findById(selectedBedId);
    if (!bed || bed.roomId !== room.id) {
      throw new BadRequestError('Selected bed does not belong to the selected room');
    }
    const isSameBed = existingActive?.bedId === selectedBedId;
    if (!isSameBed) {
      if (bed.occupancyStatus !== BED_OCCUPANCY_STATUSES.AVAILABLE) {
        throw new ConflictError('Selected bed is not available', 'BED_UNAVAILABLE');
      }
      const bedAlloc = await repos.allocations.findActiveByBed(selectedBedId);
      if (bedAlloc) {
        throw new ConflictError('Selected bed is already allocated to another participant', 'DUPLICATE_BED_ALLOCATION');
      }
    }
  } else {
    // Auto-pick first available bed if beds exist for the room
    const availableBeds = await repos.beds.listByRoom(room.id, true);
    if (availableBeds.length > 0) {
      selectedBedId = availableBeds[0]!.id;
    }
  }

  // Release previous allocation if admin is reassigning
  if (existingActive) {
    await releaseAllocationInternal(repos, existingActive, actor, 'Reassigned accommodation', now);
  }

  // Determine allocation status based on operational authority
  const settings = await repos.settings.getAll();
  let allocationStatus: AccommodationAllocationView['allocationStatus'] =
    ALLOCATION_STATUSES.ALLOCATED;

  const isCloudNode = settings.deploymentMode === DEPLOYMENT_MODES.CLOUD;
  const authorityIsLocal = settings.allocationAuthority === ALLOCATION_AUTHORITIES.LOCAL_CAMPUS;
  if (
    isCloudNode &&
    authorityIsLocal &&
    options?.authorityReachable === false &&
    settings.allowOfflineAllocationPending
  ) {
    allocationStatus = ALLOCATION_STATUSES.PENDING_CONFIRMATION;
  }

  // Re-fetch room after possible release in same room
  const freshRoom = await repos.rooms.findById(room.id);
  if (!freshRoom) throw new NotFoundError('Room not found');
  if (freshRoom.occupiedCapacity >= freshRoom.maxCapacity) {
    throw new ConflictError('Selected room has reached maximum capacity', 'ROOM_FULL');
  }

  const newOccupied = freshRoom.occupiedCapacity + 1;
  await repos.rooms.update(freshRoom.id, {
    occupiedCapacity: newOccupied,
    availabilityStatus:
      newOccupied >= freshRoom.maxCapacity
        ? ROOM_AVAILABILITY_STATUSES.FULL
        : ROOM_AVAILABILITY_STATUSES.AVAILABLE,
    updatedAt: now,
  });

  if (selectedBedId) {
    await repos.beds.updateStatus(selectedBedId, BED_OCCUPANCY_STATUSES.OCCUPIED, now);
  }

  const allocationId = uuidv4();
  const created = await repos.allocations.create({
    id: allocationId,
    participantId: participant.id,
    hostelId: hostel.id,
    roomId: freshRoom.id,
    bedId: selectedBedId,
    allocationStatus,
    expectedArrivalDate: input.expectedArrivalDate ?? null,
    expectedDepartureDate: input.expectedDepartureDate ?? null,
    remarks: input.remarks ?? null,
    allocatedBy: actor.id,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  // Update stay record allocation link if one exists
  const stay = await repos.stays.findByParticipant(participant.id);
  if (stay) {
    await repos.stays.upsert({ ...stay, allocationId: created.id, updatedAt: now });
  }

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: participant.universityId,
    action: existingActive ? 'ACCOMMODATION_MODIFIED' : 'ACCOMMODATION_ALLOCATED',
    entityType: 'accommodation_allocation',
    entityId: created.id,
    previousValue: existingActive,
    updatedValue: created,
    reason: input.remarks ?? null,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: 'accommodation_allocations',
    entityId: created.id,
    operationType: 'UPSERT',
    recordVersion: created.version,
    baseVersion: 0,
    payload: created as unknown as Record<string, unknown>,
    operatorId: actor.id,
  });

  return created;
}

export async function releaseAllocationInternal(
  repos: IRepositories,
  allocation: AccommodationAllocationView,
  actor: AuthUser,
  reason: string,
  now = new Date().toISOString()
): Promise<void> {
  await repos.allocations.updateStatus(allocation.id, ALLOCATION_STATUSES.RELEASED, now);

  if (allocation.bedId) {
    await repos.beds.updateStatus(allocation.bedId, BED_OCCUPANCY_STATUSES.AVAILABLE, now);
  }

  const room = await repos.rooms.findById(allocation.roomId);
  if (room) {
    const nextOcc = Math.max(0, room.occupiedCapacity - 1);
    const nextStatus =
      room.availabilityStatus === ROOM_AVAILABILITY_STATUSES.MAINTENANCE
        ? ROOM_AVAILABILITY_STATUSES.MAINTENANCE
        : nextOcc < room.maxCapacity
          ? ROOM_AVAILABILITY_STATUSES.AVAILABLE
          : ROOM_AVAILABILITY_STATUSES.FULL;
    await repos.rooms.update(room.id, {
      occupiedCapacity: nextOcc,
      availabilityStatus: nextStatus,
      updatedAt: now,
    });
  }

  const opId = uuidv4();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: null,
    action: 'ACCOMMODATION_RELEASED',
    entityType: 'accommodation_allocation',
    entityId: allocation.id,
    previousValue: allocation,
    updatedValue: { ...allocation, allocationStatus: ALLOCATION_STATUSES.RELEASED },
    reason,
    operationId: opId,
  });

  await repos.sync.enqueue({
    operationId: opId,
    entityType: 'accommodation_allocations',
    entityId: allocation.id,
    operationType: 'RELEASE',
    recordVersion: allocation.version + 1,
    baseVersion: allocation.version,
    payload: { id: allocation.id, allocationStatus: ALLOCATION_STATUSES.RELEASED, updatedAt: now },
    operatorId: actor.id,
  });
}
