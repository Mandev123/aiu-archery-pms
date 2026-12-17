import { cn } from '@/utils/cn';

const TONE_MAP: Record<string, string> = {
  // Success
  VERIFIED: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  CHECKED_IN: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  RETURNED: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  AVAILABLE: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  ALLOCATED: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  APPROVED: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  SYNCED: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  CONFIRMED: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  ACTIVE: 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400',
  // Warning / Pending
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  PENDING_CONFIRMATION: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  PARTIALLY_RETURNED: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  ISSUED: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  RESERVED: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  SYNCING: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  // Neutral
  NOT_CHECKED_IN: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  NOT_ISSUED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  CHECKED_OUT: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  RELEASED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  // Danger / Error
  REJECTED: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
  DAMAGED: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
  MISSING: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
  FAILED: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
  CONFLICT: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
  OPEN: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
  OCCUPIED: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
  FULL: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
  MAINTENANCE: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
  UNAVAILABLE: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
  INACTIVE: 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400',
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}): JSX.Element {
  const tone = TONE_MAP[status] ?? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
        tone,
        className
      )}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  icon,
  tone = 'default',
}: {
  label: string;
  value: number | string;
  sublabel?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
}): JSX.Element {
  const accentBar: Record<string, string> = {
    default: 'border-l-[#0F172A] dark:border-l-slate-400',
    accent: 'border-l-[#F97316]',
    success: 'border-l-[#16A34A]',
    warning: 'border-l-[#F59E0B]',
    danger: 'border-l-[#DC2626]',
  };
  return (
    <div
      className={cn(
        'rounded-xl border border-slate-200 border-l-4 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900',
        accentBar[tone]
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="mt-1 font-heading text-2xl font-bold text-slate-900 dark:text-slate-100">
            {value}
          </p>
          {sublabel && (
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{sublabel}</p>
          )}
        </div>
        {icon && (
          <div className="rounded-lg bg-slate-100 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}
