import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BedDouble,
  Building2,
  CheckCircle2,
  Database,
  FileEdit,
  LogIn,
  Package,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatIstDateTime, type AdminDashboardStats } from '@aiu-pms/shared';
import { StatCard, StatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, CardHeader, Skeleton } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';

const PIE_COLORS = ['#0F172A', '#F97316', '#16A34A'];

export function AdminDashboardPage(): JSX.Element {
  const { data: stats, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => apiRequest<AdminDashboardStats>('/dashboard/admin'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <Card className="p-6 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-[#DC2626]" />
        <p className="mt-2 font-medium text-slate-900 dark:text-slate-100">
          Failed to load dashboard statistics
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {error instanceof Error ? error.message : 'Unable to reach backend API'}
        </p>
        <Button className="mt-4" onClick={() => refetch()}>
          Retry
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            Championship Control Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live operational overview calculated directly from persisted championship records
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/register-participant">
            <Button variant="accent" size="sm">
              <UserPlus className="h-4 w-4" /> Register Participant
            </Button>
          </Link>
          <Link to="/admin/check-in">
            <Button variant="primary" size="sm">
              <LogIn className="h-4 w-4" /> Check-in Desk
            </Button>
          </Link>
          <Link to="/admin/sync">
            <Button variant="outline" size="sm">
              <Database className="h-4 w-4" /> Sync Status
            </Button>
          </Link>
          <Button variant="ghost" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Participating Universities"
          value={stats.totalUniversities}
          icon={<Building2 className="h-5 w-5" />}
        />
        <StatCard
          label="Total Participants"
          value={stats.totalParticipants}
          sublabel={`${stats.totalAthletes} Athletes • ${stats.totalCoachesAndStaff} Coaches & Staff`}
          icon={<Users className="h-5 w-5" />}
          tone="accent"
        />
        <StatCard
          label="Gender Breakdown"
          value={`${stats.totalMale}M / ${stats.totalFemale}F`}
          sublabel={stats.totalOtherGender > 0 ? `${stats.totalOtherGender} Other` : 'Male / Female'}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label="Categories (Indian / Recurve / Compound)"
          value={`${stats.categoryCounts.INDIAN} / ${stats.categoryCounts.RECURVE} / ${stats.categoryCounts.COMPOUND}`}
          sublabel={`${stats.categoryCounts.overlappingAthletes} multi-category athlete(s)`}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
      </div>

      {/* Stay, Hostel & Operations KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Check-in / Check-out / Pending"
          value={`${stats.checkedInCount} / ${stats.checkedOutCount} / ${stats.yetToArriveCount}`}
          sublabel="Checked In • Checked Out • Yet to Arrive"
          icon={<LogIn className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Hostel Bed Occupancy"
          value={`${stats.occupiedBeds} / ${stats.totalHostelCapacity}`}
          sublabel={`${stats.availableBeds} bed(s) available`}
          icon={<BedDouble className="h-5 w-5" />}
        />
        <StatCard
          label="Materials (Issued / Returned)"
          value={`${stats.totalMaterialsIssued} / ${stats.totalMaterialsReturned}`}
          sublabel={`${stats.pendingMaterialReturns} pending • ${stats.damagedOrMissingMaterials} damaged/missing`}
          icon={<Package className="h-5 w-5" />}
          tone={stats.pendingMaterialReturns > 0 ? 'warning' : 'success'}
        />
        <StatCard
          label="Corrections & Sync Queue"
          value={`${stats.pendingCorrectionRequests} / ${stats.pendingSyncOperations}`}
          sublabel={`${stats.openSyncConflicts} open sync conflict(s)`}
          icon={<FileEdit className="h-5 w-5" />}
          tone={stats.openSyncConflicts > 0 ? 'danger' : 'default'}
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="University-wise Participant Distribution"
            description="Top participating universities by registered headcount"
          />
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.charts.byUniversity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="shortName" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Participants" fill="#0F172A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Hostel Occupancy Breakdown"
            description="Occupied vs available beds per active hostel"
          />
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.charts.hostelOccupancy}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="hostelName" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="occupied" stackId="a" name="Occupied" fill="#F97316" />
                <Bar dataKey="available" stackId="a" name="Available" fill="#16A34A" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Archery Category Distribution"
            description="Athletes enrolled per division (note: multi-category athletes appear in each division)"
          />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.charts.byCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Athletes" fill="#F97316" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Gender-wise Distribution"
            description="Breakdown across all registered participants"
          />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.charts.byGender.filter((g) => g.count > 0)}
                  dataKey="count"
                  nameKey="gender"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label
                >
                  {stats.charts.byGender.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Daily Arrivals & Departures (IST)"
            description="Check-in and check-out activity by date"
          />
          <div className="h-64 p-4">
            {stats.charts.dailyArrivalsDepartures.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No check-in or check-out timestamps recorded yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stats.charts.dailyArrivalsDepartures}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="arrivals" name="Check-ins" stroke="#16A34A" strokeWidth={2} />
                  <Line type="monotone" dataKey="departures" name="Check-outs" stroke="#DC2626" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Material Distribution & Return Status"
            description="Issued, returned, pending, and damaged/missing quantities"
          />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.charts.materialStatus}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="materialName" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="returned" name="Returned" fill="#16A34A" />
                <Bar dataKey="pending" name="Pending" fill="#F59E0B" />
                <Bar dataKey="damagedOrMissing" name="Damaged/Missing" fill="#DC2626" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader
          title="Recent Audit Activity"
          description="Latest append-only operations across the system"
          action={
            <Link to="/admin/audit-logs">
              <Button variant="outline" size="sm">
                View All Logs
              </Button>
            </Link>
          }
        />
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {stats.recentActivity.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">No recent activity logged.</p>
          ) : (
            stats.recentActivity.map((log) => (
              <div key={log.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {log.action.replace(/_/g, ' ')}
                    </span>
                    <StatusBadge status={log.userRole} />
                  </div>
                  <p className="text-xs text-slate-500">
                    Entity: {log.entityType} ({log.entityId.slice(0, 8)}…)
                    {log.reason ? ` • Reason: ${log.reason}` : ''}
                  </p>
                </div>
                <span className="text-xs text-slate-400">{formatIstDateTime(log.createdAt)}</span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
