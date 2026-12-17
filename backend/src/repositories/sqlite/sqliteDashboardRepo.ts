import type Database from 'better-sqlite3';
import type { AdminDashboardStats, SupervisorDashboardStats } from '@aiu-pms/shared';
import type { IRepositories } from '../interfaces.js';

export function createSqliteDashboardRepo(
  db: Database.Database,
  getAllRepos: () => IRepositories
): IRepositories['dashboard'] {
  return {
    async getAdminStats(): Promise<AdminDashboardStats> {
      const totalUniversities = (
        db
          .prepare('SELECT COUNT(*) AS cnt FROM universities WHERE deleted_at IS NULL AND is_active = 1')
          .get() as { cnt: number }
      ).cnt;

      const pCounts = db
        .prepare(
          `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN participant_type = 'ATHLETE' THEN 1 ELSE 0 END) AS athletes,
            SUM(CASE WHEN participant_type != 'ATHLETE' THEN 1 ELSE 0 END) AS staff,
            SUM(CASE WHEN gender = 'MALE' THEN 1 ELSE 0 END) AS male,
            SUM(CASE WHEN gender = 'FEMALE' THEN 1 ELSE 0 END) AS female,
            SUM(CASE WHEN gender = 'OTHER' THEN 1 ELSE 0 END) AS other_gender
          FROM participants WHERE deleted_at IS NULL`
        )
        .get() as Record<string, number | null>;

      const catRows = db
        .prepare(
          `SELECT sc.code, COUNT(DISTINCT pc.participant_id) AS cnt
          FROM participant_categories pc
          JOIN sports_categories sc ON sc.id = pc.category_id
          JOIN participants p ON p.id = pc.participant_id AND p.deleted_at IS NULL
          GROUP BY sc.code`
        )
        .all() as Array<{ code: string; cnt: number }>;
      const catCountMap = new Map(catRows.map((r) => [r.code, r.cnt]));

      const overlappingRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM (
            SELECT pc.participant_id
            FROM participant_categories pc
            JOIN participants p ON p.id = pc.participant_id AND p.deleted_at IS NULL
            GROUP BY pc.participant_id
            HAVING COUNT(*) > 1
          )`
        )
        .get() as { cnt: number };

      const stayCounts = db
        .prepare(
          `SELECT
            SUM(CASE WHEN sr.status = 'CHECKED_IN' THEN 1 ELSE 0 END) AS checked_in,
            SUM(CASE WHEN sr.status = 'CHECKED_OUT' THEN 1 ELSE 0 END) AS checked_out
          FROM participants p
          LEFT JOIN stay_records sr ON sr.participant_id = p.id
          WHERE p.deleted_at IS NULL`
        )
        .get() as { checked_in: number | null; checked_out: number | null };

      const totalParticipants = pCounts.total ?? 0;
      const checkedInCount = stayCounts.checked_in ?? 0;
      const checkedOutCount = stayCounts.checked_out ?? 0;
      const yetToArriveCount = Math.max(0, totalParticipants - checkedInCount - checkedOutCount);

      const bedCap = db
        .prepare(
          `SELECT
            COALESCE(SUM(r.max_capacity), 0) AS total_cap,
            COALESCE(SUM(r.occupied_capacity), 0) AS occupied_cap
          FROM rooms r
          JOIN hostels h ON h.id = r.hostel_id
          WHERE r.deleted_at IS NULL AND h.deleted_at IS NULL AND h.is_active = 1`
        )
        .get() as { total_cap: number; occupied_cap: number };

      const matAgg = db
        .prepare(
          `SELECT
            COALESCE(SUM(issued_quantity), 0) AS issued,
            COALESCE(SUM(returned_quantity), 0) AS returned,
            COALESCE(SUM(damaged_quantity), 0) AS damaged,
            COALESCE(SUM(missing_quantity), 0) AS missing
          FROM materials WHERE is_active = 1`
        )
        .get() as Record<string, number>;

      const pendingCorrectionRequests = (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM correction_requests WHERE status = 'PENDING'")
          .get() as { cnt: number }
      ).cnt;

      const syncCounts = await getAllRepos().sync.countQueueByStatus();
      const openSyncConflicts = (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM sync_conflicts WHERE status = 'OPEN'")
          .get() as { cnt: number }
      ).cnt;

      const byUniversity = db
        .prepare(
          `SELECT u.full_name AS name, u.short_name AS shortName, COUNT(p.id) AS count
          FROM universities u
          LEFT JOIN participants p ON p.university_id = u.id AND p.deleted_at IS NULL
          WHERE u.deleted_at IS NULL AND u.is_active = 1
          GROUP BY u.id
          ORDER BY count DESC, u.full_name ASC
          LIMIT 12`
        )
        .all() as Array<{ name: string; shortName: string; count: number }>;

      const hostelOccupancy = db
        .prepare(
          `SELECT h.name AS hostelName,
            COALESCE(SUM(r.occupied_capacity), 0) AS occupied,
            MAX(0, COALESCE(SUM(r.max_capacity), 0) - COALESCE(SUM(r.occupied_capacity), 0)) AS available
          FROM hostels h
          LEFT JOIN rooms r ON r.hostel_id = h.id AND r.deleted_at IS NULL
          WHERE h.deleted_at IS NULL AND h.is_active = 1
          GROUP BY h.id
          ORDER BY h.name ASC`
        )
        .all() as Array<{ hostelName: string; occupied: number; available: number }>;

      const arrivalsRows = db
        .prepare(
          `SELECT substr(datetime(check_in_at, '+5 hours', '+30 minutes'), 1, 10) AS d, COUNT(*) AS cnt
          FROM stay_records WHERE check_in_at IS NOT NULL GROUP BY d`
        )
        .all() as Array<{ d: string; cnt: number }>;
      const departuresRows = db
        .prepare(
          `SELECT substr(datetime(check_out_at, '+5 hours', '+30 minutes'), 1, 10) AS d, COUNT(*) AS cnt
          FROM stay_records WHERE check_out_at IS NOT NULL GROUP BY d`
        )
        .all() as Array<{ d: string; cnt: number }>;

      const dateSet = new Set([
        ...arrivalsRows.map((r) => r.d),
        ...departuresRows.map((r) => r.d),
      ]);
      const arrMap = new Map(arrivalsRows.map((r) => [r.d, r.cnt]));
      const depMap = new Map(departuresRows.map((r) => [r.d, r.cnt]));
      const dailyArrivalsDepartures = Array.from(dateSet)
        .sort()
        .map((date) => ({
          date,
          arrivals: arrMap.get(date) ?? 0,
          departures: depMap.get(date) ?? 0,
        }));

      const matRows = db
        .prepare(
          `SELECT name AS materialName, issued_quantity AS issued, returned_quantity AS returned,
            damaged_quantity + missing_quantity AS damagedOrMissing,
            MAX(0, issued_quantity - returned_quantity - damaged_quantity - missing_quantity) AS pending
          FROM materials WHERE is_active = 1 ORDER BY name ASC`
        )
        .all() as Array<{
        materialName: string;
        issued: number;
        returned: number;
        pending: number;
        damagedOrMissing: number;
      }>;

      const recentActivity = (await getAllRepos().auditLogs.list({ page: 1, pageSize: 10 })).items;

      const totalIssued = matAgg.issued ?? 0;
      const totalReturned = matAgg.returned ?? 0;
      const damagedOrMissing = (matAgg.damaged ?? 0) + (matAgg.missing ?? 0);

      return {
        totalUniversities,
        totalParticipants,
        totalAthletes: pCounts.athletes ?? 0,
        totalCoachesAndStaff: pCounts.staff ?? 0,
        totalMale: pCounts.male ?? 0,
        totalFemale: pCounts.female ?? 0,
        totalOtherGender: pCounts.other_gender ?? 0,
        categoryCounts: {
          INDIAN: catCountMap.get('INDIAN') ?? 0,
          RECURVE: catCountMap.get('RECURVE') ?? 0,
          COMPOUND: catCountMap.get('COMPOUND') ?? 0,
          overlappingAthletes: overlappingRow.cnt,
        },
        checkedInCount,
        checkedOutCount,
        yetToArriveCount,
        totalHostelCapacity: bedCap.total_cap,
        occupiedBeds: bedCap.occupied_cap,
        availableBeds: Math.max(0, bedCap.total_cap - bedCap.occupied_cap),
        totalMaterialsIssued: totalIssued,
        totalMaterialsReturned: totalReturned,
        pendingMaterialReturns: Math.max(0, totalIssued - totalReturned - damagedOrMissing),
        damagedOrMissingMaterials: damagedOrMissing,
        pendingCorrectionRequests,
        pendingSyncOperations: syncCounts.PENDING + syncCounts.FAILED,
        openSyncConflicts,
        charts: {
          byUniversity,
          byCategory: [
            { category: 'Indian', count: catCountMap.get('INDIAN') ?? 0 },
            { category: 'Recurve', count: catCountMap.get('RECURVE') ?? 0 },
            { category: 'Compound', count: catCountMap.get('COMPOUND') ?? 0 },
          ],
          byGender: [
            { gender: 'Male', count: pCounts.male ?? 0 },
            { gender: 'Female', count: pCounts.female ?? 0 },
            { gender: 'Other', count: pCounts.other_gender ?? 0 },
          ],
          hostelOccupancy,
          dailyArrivalsDepartures,
          materialStatus: matRows,
        },
        recentActivity,
      };
    },

    async getSupervisorStats(universityId: string): Promise<SupervisorDashboardStats> {
      const univ = db
        .prepare('SELECT full_name FROM universities WHERE id = ?')
        .get(universityId) as { full_name: string } | undefined;

      const pCounts = db
        .prepare(
          `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN participant_type = 'ATHLETE' THEN 1 ELSE 0 END) AS athletes,
            SUM(CASE WHEN participant_type != 'ATHLETE' THEN 1 ELSE 0 END) AS staff
          FROM participants WHERE university_id = ? AND deleted_at IS NULL`
        )
        .get(universityId) as Record<string, number | null>;

      const catRows = db
        .prepare(
          `SELECT sc.code, COUNT(DISTINCT pc.participant_id) AS cnt
          FROM participant_categories pc
          JOIN sports_categories sc ON sc.id = pc.category_id
          JOIN participants p ON p.id = pc.participant_id
          WHERE p.university_id = ? AND p.deleted_at IS NULL
          GROUP BY sc.code`
        )
        .all(universityId) as Array<{ code: string; cnt: number }>;
      const catMap = new Map(catRows.map((r) => [r.code, r.cnt]));

      const stayCounts = db
        .prepare(
          `SELECT
            SUM(CASE WHEN sr.status = 'CHECKED_IN' THEN 1 ELSE 0 END) AS checked_in,
            SUM(CASE WHEN sr.status = 'CHECKED_OUT' THEN 1 ELSE 0 END) AS checked_out
          FROM participants p
          LEFT JOIN stay_records sr ON sr.participant_id = p.id
          WHERE p.university_id = ? AND p.deleted_at IS NULL`
        )
        .get(universityId) as { checked_in: number | null; checked_out: number | null };

      const matRows = db
        .prepare(
          `SELECT mt.transaction_type, COALESCE(SUM(mt.quantity), 0) AS qty
          FROM material_transactions mt
          JOIN participants p ON p.id = mt.participant_id
          WHERE p.university_id = ? AND p.deleted_at IS NULL
          GROUP BY mt.transaction_type`
        )
        .all(universityId) as Array<{ transaction_type: string; qty: number }>;
      const mMap = new Map(matRows.map((r) => [r.transaction_type, r.qty]));
      const issued = mMap.get('ISSUE') ?? 0;
      const returned = mMap.get('RETURN') ?? 0;
      const damaged = mMap.get('DAMAGE') ?? 0;
      const missing = mMap.get('MISSING') ?? 0;

      const pendingCorrectionRequests = (
        db
          .prepare(
            "SELECT COUNT(*) AS cnt FROM correction_requests WHERE university_id = ? AND status = 'PENDING'"
          )
          .get(universityId) as { cnt: number }
      ).cnt;

      const totalParticipants = pCounts.total ?? 0;
      const checkedInCount = stayCounts.checked_in ?? 0;
      const checkedOutCount = stayCounts.checked_out ?? 0;

      return {
        universityId,
        universityName: univ?.full_name ?? 'Assigned University',
        totalParticipants,
        totalAthletes: pCounts.athletes ?? 0,
        totalCoachesAndStaff: pCounts.staff ?? 0,
        categoryCounts: {
          INDIAN: catMap.get('INDIAN') ?? 0,
          RECURVE: catMap.get('RECURVE') ?? 0,
          COMPOUND: catMap.get('COMPOUND') ?? 0,
        },
        checkedInCount,
        checkedOutCount,
        pendingArrivalsCount: Math.max(0, totalParticipants - checkedInCount - checkedOutCount),
        materialsIssued: issued,
        materialsReturned: returned,
        pendingMaterialReturns: Math.max(0, issued - returned - damaged - missing),
        pendingCorrectionRequests,
      };
    },
  };
}
