import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Clock,
  FileEdit,
  LogIn,
  LogOut,
  Package,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import type { SupervisorDashboardStats } from '@aiu-pms/shared';
import { StatCard } from '@/components/common/StatusBadge';
import { Button, Card, CardHeader, Skeleton } from '@/components/ui/primitives';
import { apiRequest } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

export function SupervisorDashboardPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const hasUniversity = Boolean(user?.universityId);

  const { data: stats, isLoading, error, refetch } = useQuery({
    queryKey: ['supervisor-dashboard', user?.universityId],
    enabled: hasUniversity,
    queryFn: () => apiRequest<SupervisorDashboardStats>('/dashboard/supervisor'),
  });

  if (!hasUniversity) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <Clock className="mx-auto h-10 w-10 text-[#F59E0B]" />
        <h2 className="mt-3 font-heading text-xl font-bold text-slate-900 dark:text-white">
          Awaiting University Assignment
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Your account has been created, and a Championship Administrator must assign your
          university before you can register or view participant records.
        </p>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
    );
  }

  if (error || !stats) {
    return (
      <Card className="p-6 text-center">
        <p className="text-sm text-[#DC2626]">
          {error instanceof Error ? error.message : 'Unable to load university statistics'}
        </p>
        <Button className="mt-3" onClick={() => refetch()}>
          Retry
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
            University Supervisor Portal
          </span>
          <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
            {stats.universityName}
          </h1>
          <p className="text-xs text-slate-500">
            All metrics and participant operations are strictly scoped to your assigned university.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/supervisor/register-participant">
            <Button variant="accent" size="sm">
              <UserPlus className="h-4 w-4" /> Register Participant
            </Button>
          </Link>
          <Link to="/supervisor/check-in">
            <Button variant="primary" size="sm">
              <LogIn className="h-4 w-4" /> Check-in
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Registered Participants"
          value={stats.totalParticipants}
          sublabel={`${stats.totalAthletes} Athletes • ${stats.totalCoachesAndStaff} Coaches/Staff`}
          icon={<Users className="h-5 w-5" />}
          tone="accent"
        />
        <StatCard
          label="Category Breakdown"
          value={`${stats.categoryCounts.INDIAN} / ${stats.categoryCounts.RECURVE} / ${stats.categoryCounts.COMPOUND}`}
          sublabel="Indian • Recurve • Compound"
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label="Check-in / Check-out / Pending"
          value={`${stats.checkedInCount} / ${stats.checkedOutCount} / ${stats.pendingArrivalsCount}`}
          sublabel="Checked In • Checked Out • Pending Arrival"
          icon={<LogOut className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Materials (Issued / Returned)"
          value={`${stats.materialsIssued} / ${stats.materialsReturned}`}
          sublabel={`${stats.pendingMaterialReturns} pending return(s)`}
          icon={<Package className="h-5 w-5" />}
          tone={stats.pendingMaterialReturns > 0 ? 'warning' : 'success'}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader
            title="Pending Correction Requests"
            description="Submitted records are locked; request admin corrections here."
          />
          <div className="flex items-center justify-between p-5">
            <div>
              <p className="font-heading text-3xl font-bold text-slate-900 dark:text-white">
                {stats.pendingCorrectionRequests}
              </p>
              <p className="text-xs text-slate-500">Awaiting admin review</p>
            </div>
            <Link to="/supervisor/corrections">
              <Button variant="outline" size="sm">
                <FileEdit className="h-4 w-4" /> Manage Requests
              </Button>
            </Link>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Quick Desk Actions"
            description="Navigate directly to participant arrival and material workflows"
          />
          <div className="grid grid-cols-2 gap-2 p-5">
            <Link to="/supervisor/participants">
              <Button variant="outline" className="w-full justify-start">
                <Users className="h-4 w-4" /> My Participants
              </Button>
            </Link>
            <Link to="/supervisor/materials">
              <Button variant="outline" className="w-full justify-start">
                <Package className="h-4 w-4" /> Material Desk
              </Button>
            </Link>
            <Link to="/supervisor/check-in">
              <Button variant="outline" className="w-full justify-start">
                <LogIn className="h-4 w-4" /> Check-in
              </Button>
            </Link>
            <Link to="/supervisor/check-out">
              <Button variant="outline" className="w-full justify-start">
                <LogOut className="h-4 w-4" /> Check-out
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
