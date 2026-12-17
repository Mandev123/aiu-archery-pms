import { formatIstDateTime } from '@aiu-pms/shared';
import { ShieldCheck } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Card, CardHeader } from '@/components/ui/primitives';
import { useAuthStore } from '@/stores/authStore';

export function ProfilePage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const offlineToken = useAuthStore((s) => s.offlineToken);

  if (!user) return <></>;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-heading text-2xl font-bold text-slate-900 dark:text-white">
        Account Profile & Session
      </h1>
      <Card>
        <CardHeader
          title={user.fullName}
          description={user.email}
          action={<StatusBadge status={user.role} />}
        />
        <div className="grid grid-cols-1 gap-4 p-5 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-500">Contact Number</p>
            <p className="font-medium text-slate-900 dark:text-slate-100">{user.contactNumber}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Assigned University</p>
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {user.universityName ?? 'All Universities (Global Admin)'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Authentication Mode</p>
            <p className="font-medium uppercase text-slate-900 dark:text-slate-100">
              {user.authMode}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Session Expires (IST)</p>
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {formatIstDateTime(user.sessionExpiresAt)}
            </p>
          </div>
        </div>
        <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
            Offline campus resilience token:{' '}
            {offlineToken ? 'Active & cached for short-term outages' : 'Online session only'}
          </span>
        </div>
      </Card>
    </div>
  );
}
