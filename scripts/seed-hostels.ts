import { v4 as uuidv4 } from 'uuid';
import {
  BED_OCCUPANCY_STATUSES,
  HOSTEL_TYPES,
  ROOM_AVAILABILITY_STATUSES,
  type BedRecord,
  type HostelType,
} from '@aiu-pms/shared';
import { getSqliteDb } from '../backend/src/database/sqlite.js';
import { getFirebaseFirestore } from '../backend/src/config/firebase.js';
import { getPrimaryDataStore } from '../backend/src/repositories/factory.js';

export interface OfficialHostelSeed {
  name: string;
  hostelType: HostelType;
  capacity: number | null; // null = Unknown
}

export const TEZPUR_HOSTELS: OfficialHostelSeed[] = [
  { name: "Charaideo Men's Hostel", hostelType: HOSTEL_TYPES.MALE, capacity: 282 },
  { name: "Nilachal Men's Hostel", hostelType: HOSTEL_TYPES.MALE, capacity: 430 },
  { name: "Kanchenjungha Men's Hostel", hostelType: HOSTEL_TYPES.MALE, capacity: 430 },
  { name: "Patkai Men's Hostel", hostelType: HOSTEL_TYPES.MALE, capacity: 444 },
  { name: "Saraighat C. V. Raman Men's Hostel", hostelType: HOSTEL_TYPES.MALE, capacity: 447 },
  { name: "Transit Men's Hostel 1", hostelType: HOSTEL_TYPES.MALE, capacity: 161 },
  { name: "Transit Men's Hostel 2", hostelType: HOSTEL_TYPES.MALE, capacity: 36 },
  { name: "Lachit Borphukan Men's Hostel", hostelType: HOSTEL_TYPES.MALE, capacity: 500 },
  { name: "Bordoichila Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: 144 },
  { name: "Subansiri Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: 202 },
  { name: "Pragjyotika Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: 150 },
  { name: "Dhansiri Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: 188 },
  { name: "Kopili Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: 200 },
  { name: "Pobitora Madam Curie Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: 316 },
  { name: "New Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: 242 },
  { name: "Jiri Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: null },
  { name: "Kanaklata Barua Women's Hostel", hostelType: HOSTEL_TYPES.FEMALE, capacity: 500 },
  { name: 'Nelson Mandela International Hostel', hostelType: HOSTEL_TYPES.INTERNATIONAL, capacity: 44 },
  { name: 'Married Scholar Hostel', hostelType: HOSTEL_TYPES.OTHER, capacity: null },
  { name: 'Niribili Guest House', hostelType: HOSTEL_TYPES.OTHER, capacity: null },
];

export async function seedOfficialHostels(): Promise<{
  hostelsCount: number;
  roomsCreated: number;
}> {
  const store = getPrimaryDataStore();
  const now = new Date().toISOString();
  let hostelsCount = 0;
  let roomsCreated = 0;

  // Fast-path reused statements for SQLite to insert ~2,388 rooms & ~4,774 beds in one transaction
  if (store.adapterName === 'sqlite') {
    const db = getSqliteDb();
    const findHostelStmt = db.prepare(
      'SELECT id FROM hostels WHERE lower(name) = lower(?) AND deleted_at IS NULL'
    );
    const insertHostelStmt = db.prepare(
      `INSERT INTO hostels (
        id, name, hostel_type, total_rooms, total_capacity, supervisor_name,
        supervisor_contact, is_active, remarks, version, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?, NULL)`
    );
    const countRoomsStmt = db.prepare(
      'SELECT COUNT(*) AS cnt FROM rooms WHERE hostel_id = ? AND deleted_at IS NULL'
    );
    const insertRoomStmt = db.prepare(
      `INSERT INTO rooms (
        id, hostel_id, room_number, floor, max_capacity, occupied_capacity,
        availability_status, remarks, version, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, 0, 'AVAILABLE', NULL, 1, ?, ?, NULL)`
    );
    const insertBedStmt = db.prepare(
      `INSERT INTO beds (id, room_id, bed_number, occupancy_status, version, created_at, updated_at)
      VALUES (?, ?, ?, 'AVAILABLE', 1, ?, ?)`
    );
    const updateHostelTotalsStmt = db.prepare(
      'UPDATE hostels SET total_rooms = ?, total_capacity = ?, updated_at = ? WHERE id = ?'
    );

    db.transaction(() => {
      for (const h of TEZPUR_HOSTELS) {
        const existing = findHostelStmt.get(h.name) as { id: string } | undefined;
        let hostelId = existing?.id;
        if (!hostelId) {
          hostelId = uuidv4();
          insertHostelStmt.run(
            hostelId,
            h.name,
            h.hostelType,
            0,
            0,
            'Hostel Warden',
            '+91-3712-275000',
            h.capacity === null
              ? 'Capacity: Unknown (pending verification)'
              : 'Tezpur University Campus Hostel',
            now,
            now
          );
          hostelsCount++;
        }

        if (h.capacity && h.capacity > 0) {
          const roomCount = (countRoomsStmt.get(hostelId) as { cnt: number }).cnt;
          if (roomCount === 0) {
            const totalRoomsForHostel = Math.ceil(h.capacity / 2);
            let remainingBeds = h.capacity;

            for (let i = 0; i < totalRoomsForHostel; i++) {
              const roomNumber = String(101 + i); // Always starts from 101
              const cap = remainingBeds >= 2 ? 2 : 1;
              remainingBeds -= cap;
              const roomId = uuidv4();
              const floor = i < 50 ? '1st Floor' : i < 120 ? '2nd Floor' : '3rd Floor';

              insertRoomStmt.run(roomId, hostelId, roomNumber, floor, cap, now, now);
              roomsCreated++;

              insertBedStmt.run(uuidv4(), roomId, 'A', now, now);
              if (cap === 2) {
                insertBedStmt.run(uuidv4(), roomId, 'B', now, now);
              }
            }
            updateHostelTotalsStmt.run(totalRoomsForHostel, h.capacity, now, hostelId);
          }
        }
      }
    })();

    return { hostelsCount, roomsCreated };
  }

  // Fast-path batched writes for Firestore (max 500 writes/batch)
  const firestore = getFirebaseFirestore();
  if (store.adapterName === 'firestore' && firestore) {
    let batch = firestore.batch();
    let opCount = 0;
    const flushBatch = async () => {
      if (opCount > 0) {
        await batch.commit();
        batch = firestore.batch();
        opCount = 0;
      }
    };
    const addOp = async (fn: (b: FirebaseFirestore.WriteBatch) => void) => {
      fn(batch);
      opCount++;
      if (opCount >= 450) {
        await flushBatch();
      }
    };

    const repos = store.getRepos();
    const existingHostels = await repos.hostels.list(true);
    const byName = new Map(existingHostels.map((h) => [h.name.toLowerCase(), h]));

    for (const h of TEZPUR_HOSTELS) {
      let hostel = byName.get(h.name.toLowerCase());
      if (!hostel) {
        const id = uuidv4();
        const totalRooms = h.capacity && h.capacity > 0 ? Math.ceil(h.capacity / 2) : 0;
        const totalCap = h.capacity ?? 0;
        hostel = {
          id,
          name: h.name,
          hostelType: h.hostelType,
          totalRooms,
          totalCapacity: totalCap,
          supervisorName: 'Hostel Warden',
          supervisorContact: '+91-3712-275000',
          isActive: true,
          remarks:
            h.capacity === null
              ? 'Capacity: Unknown (pending verification)'
              : 'Tezpur University Campus Hostel',
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        await addOp((b) => b.set(firestore.collection('hostels').doc(id), hostel));
        hostelsCount++;
      }

      if (h.capacity && h.capacity > 0) {
        const existingRoomsSnap = await firestore
          .collection('rooms')
          .where('hostelId', '==', hostel.id)
          .limit(1)
          .get();
        if (existingRoomsSnap.empty) {
          const totalRoomsForHostel = Math.ceil(h.capacity / 2);
          let remainingBeds = h.capacity;

          for (let i = 0; i < totalRoomsForHostel; i++) {
            const roomNumber = String(101 + i);
            const cap = remainingBeds >= 2 ? 2 : 1;
            remainingBeds -= cap;
            const roomId = uuidv4();
            const floor = i < 50 ? '1st Floor' : i < 120 ? '2nd Floor' : '3rd Floor';

            await addOp((b) =>
              b.set(firestore.collection('rooms').doc(roomId), {
                id: roomId,
                hostelId: hostel!.id,
                roomNumber,
                floor,
                maxCapacity: cap,
                occupiedCapacity: 0,
                availabilityStatus: ROOM_AVAILABILITY_STATUSES.AVAILABLE,
                remarks: null,
                version: 1,
                createdAt: now,
                updatedAt: now,
                deletedAt: null,
              })
            );
            roomsCreated++;

            for (const label of ['A', 'B'].slice(0, cap)) {
              const bedId = uuidv4();
              await addOp((b) =>
                b.set(firestore.collection('beds').doc(bedId), {
                  id: bedId,
                  roomId,
                  bedNumber: label,
                  occupancyStatus: BED_OCCUPANCY_STATUSES.AVAILABLE,
                  version: 1,
                  createdAt: now,
                  updatedAt: now,
                })
              );
            }
          }
        }
      }
    }
    await flushBatch();
    return { hostelsCount, roomsCreated };
  }

  // Fallback generic adapter path
  await store.runTransaction(async (repos) => {
    for (const h of TEZPUR_HOSTELS) {
      let hostel = await repos.hostels.findByName(h.name);
      if (!hostel) {
        hostel = await repos.hostels.create({
          id: uuidv4(),
          name: h.name,
          hostelType: h.hostelType,
          totalRooms: 0,
          totalCapacity: 0,
          supervisorName: 'Hostel Warden',
          supervisorContact: '+91-3712-275000',
          isActive: true,
          remarks:
            h.capacity === null
              ? 'Capacity: Unknown (pending verification)'
              : 'Tezpur University Campus Hostel',
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        });
        hostelsCount++;
      }

      if (h.capacity && h.capacity > 0) {
        const existingRooms = await repos.rooms.list(hostel.id, false);
        if (existingRooms.length === 0) {
          const totalRoomsForHostel = Math.ceil(h.capacity / 2);
          let remainingBeds = h.capacity;

          for (let i = 0; i < totalRoomsForHostel; i++) {
            const roomNumber = String(101 + i);
            const cap = remainingBeds >= 2 ? 2 : 1;
            remainingBeds -= cap;

            const room = await repos.rooms.create({
              id: uuidv4(),
              hostelId: hostel.id,
              roomNumber,
              floor: i < 50 ? '1st Floor' : i < 120 ? '2nd Floor' : '3rd Floor',
              maxCapacity: cap,
              occupiedCapacity: 0,
              availabilityStatus: ROOM_AVAILABILITY_STATUSES.AVAILABLE,
              remarks: null,
              version: 1,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            });
            roomsCreated++;

            const bedLabels = ['A', 'B'].slice(0, cap);
            const bedsToCreate: BedRecord[] = bedLabels.map((label) => ({
              id: uuidv4(),
              roomId: room.id,
              bedNumber: label,
              occupancyStatus: BED_OCCUPANCY_STATUSES.AVAILABLE,
              version: 1,
              createdAt: now,
              updatedAt: now,
            }));
            await repos.beds.createMany(bedsToCreate);
          }
          await repos.hostels.recomputeTotals(hostel.id);
        }
      }
    }
  });

  return { hostelsCount, roomsCreated };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedOfficialHostels()
    .then((res) => {
      console.log(
        `Hostels ensured (${TEZPUR_HOSTELS.length} total, ${res.hostelsCount} newly added, ${res.roomsCreated} rooms starting from 101 with Beds A/B).`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('Failed to seed hostels:', err);
      process.exit(1);
    });
}
