import { v4 as uuidv4 } from 'uuid';
import {
  ARCHERY_CATEGORIES,
  GENDERS,
  HOSTEL_TYPES,
  MATERIAL_CONDITIONS,
  MATERIAL_TRANSACTION_TYPES,
  PARTICIPANT_TYPES,
  ROLES,
  type AuthUser,
} from '@aiu-pms/shared';
import { getPrimaryDataStore } from '../backend/src/repositories/factory.js';
import { allocateAccommodationTx } from '../backend/src/services/accommodationService.js';
import { recordMaterialTransactionTx } from '../backend/src/services/materialService.js';
import { registerParticipantTx } from '../backend/src/services/participantService.js';
import { recordCheckInTx } from '../backend/src/services/stayService.js';
import { hashPassword } from '../backend/src/utils/crypto.js';
import { seedOfficialHostels } from './seed-hostels.js';
import { seedOfficialUniversities } from './seed-universities.js';

export async function runSeedData(): Promise<void> {
  const store = getPrimaryDataStore();
  const now = new Date().toISOString();

  // 1. Ensure all 57 universities + Other, and all 20 hostels with exact capacities (rooms starting 101, beds A/B)
  const universities = await seedOfficialUniversities();
  await seedOfficialHostels();

  await store.runTransaction(async (repos) => {
    const existingAdmin = await repos.users.findByEmail('admin.dev@aiu-pms.local');
    if (existingAdmin) {
      console.log('Development users and sample participants already seeded; skipping.');
      return;
    }

    const adminUser = await repos.users.create({
      id: uuidv4(),
      firebaseUid: null,
      fullName: 'Championship Admin (Dev)',
      email: 'admin.dev@aiu-pms.local',
      contactNumber: '+91-9000000001',
      role: ROLES.ADMIN,
      universityId: null,
      passwordHash: hashPassword('DevAdmin@2026!'),
      isActive: true,
      lastLoginAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    const actorAdmin: AuthUser = {
      id: adminUser.id,
      firebaseUid: null,
      email: adminUser.email,
      fullName: adminUser.fullName,
      contactNumber: adminUser.contactNumber,
      role: ROLES.ADMIN,
      universityId: null,
      isActive: true,
      authMode: 'local',
      sessionExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };

    const tezu = universities.find((u) => u.code === 'TEZU') ?? universities[0]!;
    const bhu = universities.find((u) => u.code === 'BHU') ?? universities[1]!;
    const du = universities.find((u) => u.code === 'DU') ?? universities[2]!;
    const jnu = universities.find((u) => u.code === 'JNU') ?? universities[3]!;

    await repos.users.create({
      id: uuidv4(),
      firebaseUid: null,
      fullName: 'Tezpur Supervisor (Dev)',
      email: 'supervisor.tezu@aiu-pms.local',
      contactNumber: '+91-9000090001',
      role: ROLES.SUPERVISOR,
      universityId: tezu.id,
      passwordHash: hashPassword('DevSupervisor@2026!'),
      isActive: true,
      lastLoginAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    // Add initial stock to default materials
    const mats = await repos.materials.list();
    for (const m of mats) {
      await recordMaterialTransactionTx(
        repos,
        {
          materialId: m.id,
          transactionType: MATERIAL_TRANSACTION_TYPES.STOCK_ADDITION,
          quantity: 200,
          condition: MATERIAL_CONDITIONS.NEW,
          remarks: 'Initial championship seed stock',
        },
        actorAdmin
      );
    }

    const hostels = await repos.hostels.list(false);
    const maleHostel = hostels.find((h) => h.hostelType === HOSTEL_TYPES.MALE && h.totalRooms > 0)!;
    const femaleHostel = hostels.find((h) => h.hostelType === HOSTEL_TYPES.FEMALE && h.totalRooms > 0)!;
    const maleRooms = await repos.rooms.list(maleHostel.id, true);
    const femaleRooms = await repos.rooms.list(femaleHostel.id, true);

    const sampleParticipants = [
      {
        univId: tezu.id,
        fullName: 'Aarav Kalita (Seed)',
        gender: GENDERS.MALE,
        phone: '+91-9111000001',
        emg: '+91-9111000091',
        type: PARTICIPANT_TYPES.ATHLETE,
        cats: [ARCHERY_CATEGORIES.RECURVE],
        checkIn: true,
      },
      {
        univId: tezu.id,
        fullName: 'Ananya Baruah (Seed)',
        gender: GENDERS.FEMALE,
        phone: '+91-9111000002',
        emg: '+91-9111000092',
        type: PARTICIPANT_TYPES.ATHLETE,
        cats: [ARCHERY_CATEGORIES.COMPOUND, ARCHERY_CATEGORIES.RECURVE],
        checkIn: true,
      },
      {
        univId: bhu.id,
        fullName: 'Rohan Sharma (Seed)',
        gender: GENDERS.MALE,
        phone: '+91-9111000003',
        emg: '+91-9111000093',
        type: PARTICIPANT_TYPES.ATHLETE,
        cats: [ARCHERY_CATEGORIES.INDIAN],
        checkIn: true,
      },
      {
        univId: du.id,
        fullName: 'Priya Verma (Seed)',
        gender: GENDERS.FEMALE,
        phone: '+91-9111000004',
        emg: '+91-9111000094',
        type: PARTICIPANT_TYPES.ATHLETE,
        cats: [ARCHERY_CATEGORIES.RECURVE],
        checkIn: false,
      },
      {
        univId: jnu.id,
        fullName: 'Coach D. Sarma (Seed)',
        gender: GENDERS.MALE,
        phone: '+91-9111000005',
        emg: '+91-9111000095',
        type: PARTICIPANT_TYPES.COACH,
        cats: [],
        checkIn: true,
      },
    ];

    let maleRoomIdx = 0;
    let femaleRoomIdx = 0;

    for (const sp of sampleParticipants) {
      const p = await registerParticipantTx(
        repos,
        {
          universityId: sp.univId,
          fullName: sp.fullName,
          gender: sp.gender,
          contactNumber: sp.phone,
          emergencyContactNumber: sp.emg,
          email: null,
          participantType: sp.type,
          categories: sp.cats,
          remarks: 'Development seed participant',
        },
        actorAdmin
      );

      const isFemale = sp.gender === GENDERS.FEMALE;
      const targetHostel = isFemale ? femaleHostel : maleHostel;
      const targetRoom = isFemale
        ? femaleRooms[Math.floor(femaleRoomIdx++ / 2)]!
        : maleRooms[Math.floor(maleRoomIdx++ / 2)]!;

      await allocateAccommodationTx(
        repos,
        {
          participantId: p.id,
          hostelId: targetHostel.id,
          roomId: targetRoom.id,
        },
        actorAdmin
      );

      if (sp.checkIn) {
        await recordCheckInTx(
          repos,
          { participantId: p.id, remarks: 'Checked in during seed' },
          actorAdmin
        );
        for (const m of mats.slice(0, 2)) {
          await recordMaterialTransactionTx(
            repos,
            {
              participantId: p.id,
              materialId: m.id,
              transactionType: MATERIAL_TRANSACTION_TYPES.ISSUE,
              quantity: 1,
              condition: MATERIAL_CONDITIONS.GOOD,
              remarks: 'Seed bedding issue',
            },
            actorAdmin
          );
        }
      }
    }

    console.log('Development seed data populated successfully.');
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runSeedData()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
