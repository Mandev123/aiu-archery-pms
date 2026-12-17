import React, { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Building2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Database,
  FileBarChart2,
  FileEdit,
  History,
  Home,
  Hotel,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Package,
  PackagePlus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROLES } from '@aiu-pms/shared';
import { TezpurLogo } from '@/components/common/Logos';
import { apiRequest } from '@/services/apiClient';
import { signOutFirebase } from '@/services/firebaseClient';
import { offlineDb } from '@/services/offlineDb';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { cn } from '@/utils/cn';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    group: 'Overview',
    items: [
      { label: 'Dashboard', to: '/admin/dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    ],
  },
  {
    group: 'Universities & People',
    items: [
      { label: 'Universities', to: '/admin/universities', icon: <Building2 className="h-4 w-4" /> },
      { label: 'Supervisors', to: '/admin/supervisors', icon: <ShieldCheck className="h-4 w-4" /> },
      { label: 'Participants', to: '/admin/participants', icon: <Users className="h-4 w-4" /> },
      { label: 'Register Participant', to: '/admin/register-participant', icon: <UserPlus className="h-4 w-4" /> },
    ],
  },
  {
    group: 'Accommodation',
    items: [
      { label: 'Hostels', to: '/admin/hostels', icon: <Hotel className="h-4 w-4" /> },
      { label: 'Rooms & Beds', to: '/admin/rooms-beds', icon: <Home className="h-4 w-4" /> },
      { label: 'Allocations', to: '/admin/allocations', icon: <CheckSquare className="h-4 w-4" /> },
    ],
  },
  {
    group: 'Operations',
    items: [
      { label: 'Check-in', to: '/admin/check-in', icon: <LogIn className="h-4 w-4" /> },
      { label: 'Check-out', to: '/admin/check-out', icon: <LogOut className="h-4 w-4" /> },
      { label: 'Inventory', to: '/admin/inventory', icon: <Package className="h-4 w-4" /> },
      { label: 'Material Ledger', to: '/admin/material-transactions', icon: <PackagePlus className="h-4 w-4" /> },
      { label: 'Correction Requests', to: '/admin/corrections', icon: <FileEdit className="h-4 w-4" /> },
    ],
  },
  {
    group: 'Reports & Governance',
    items: [
      { label: 'Reports', to: '/admin/reports', icon: <FileBarChart2 className="h-4 w-4" /> },
      { label: 'Audit Logs', to: '/admin/audit-logs', icon: <History className="h-4 w-4" /> },
      { label: 'Database Sync', to: '/admin/sync', icon: <Database className="h-4 w-4" /> },
      { label: 'Settings', to: '/admin/settings', icon: <Settings className="h-4 w-4" /> },
    ],
  },
];

const SUPERVISOR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/supervisor/dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { label: 'Register Participant', to: '/supervisor/register-participant', icon: <UserPlus className="h-4 w-4" /> },
  { label: 'My Participants', to: '/supervisor/participants', icon: <Users className="h-4 w-4" /> },
  { label: 'Check-in', to: '/supervisor/check-in', icon: <LogIn className="h-4 w-4" /> },
  { label: 'Check-out', to: '/supervisor/check-out', icon: <LogOut className="h-4 w-4" /> },
  { label: 'Materials', to: '/supervisor/materials', icon: <Package className="h-4 w-4" /> },
  { label: 'Correction Requests', to: '/supervisor/corrections', icon: <ClipboardCheck className="h-4 w-4" /> },
];

export function DashboardLayout(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const {
    sidebarCollapsed,
    toggleSidebar,
    mobileMenuOpen,
    setMobileMenuOpen,
    darkMode,
    toggleDarkMode,
    isOnline,
  } = useUiStore();

  const location = useLocation();
  const navigate = useNavigate();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [syncingOffline, setSyncingOffline] = useState(false);

  const pendingOfflineCount =
    useLiveQuery(() => offlineDb.pendingOperations.count(), []) ?? 0;

  const isAdmin = user?.role === ROLES.ADMIN;
  const profilePath = isAdmin ? '/admin/profile' : '/supervisor/profile';

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' }).catch(() => undefined);
      await signOutFirebase();
    } finally {
      clearSession();
      toast.success('Logged out securely');
      navigate('/login', { replace: true });
    }
  };

  const handleReplayOfflineQueue = async () => {
    if (!isOnline) {
      toast.error('Cannot flush offline queue while browser is offline');
      return;
    }
    setSyncingOffline(true);
    try {
      const items = await offlineDb.pendingOperations.orderBy('createdAt').toArray();
      let okCount = 0;
      for (const item of items) {
        try {
          await apiRequest(item.endpoint, {
            method: item.method,
            body: JSON.stringify(item.payload),
          });
          if (item.id !== undefined) await offlineDb.pendingOperations.delete(item.id);
          okCount++;
        } catch (err) {
          if (item.id !== undefined) {
            await offlineDb.pendingOperations.update(item.id, {
              status: 'FAILED_OFFLINE',
              errorMessage: err instanceof Error ? err.message : 'Sync failed',
            });
          }
        }
      }
      if (okCount > 0) {
        toast.success(`Synced ${okCount} pending offline operation(s) to server`);
      } else if (items.length > 0) {
        toast.warning('Some offline operations failed; check details before retrying');
      }
    } finally {
      setSyncingOffline(false);
    }
  };

  const toggleGroup = (name: string) =>
    setCollapsedGroups((prev) => ({ ...prev, [name]: !prev[name] }));

  const renderNavLink = (item: NavItem) => {
    const active = location.pathname === item.to;
    return (
      <Link
        key={item.to}
        to={item.to}
        onClick={() => setMobileMenuOpen(false)}
        className={cn(
          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          active
            ? 'bg-[#F97316] text-white shadow-xs'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        )}
        title={sidebarCollapsed ? item.label : undefined}
      >
        <span className="shrink-0">{item.icon}</span>
        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
      </Link>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0F172A] text-white">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-3.5">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <TezpurLogo className="h-9 w-9 shrink-0" />
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="font-heading text-sm font-bold tracking-wide text-white">AIU-PMS</p>
              <p className="truncate text-[10px] text-slate-400">Tezpur University</p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={toggleSidebar}
          className="hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:inline-flex"
          aria-label="Toggle sidebar"
        >
          {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
        {isAdmin ? (
          ADMIN_NAV_GROUPS.map((grp) => {
            const isClosed = collapsedGroups[grp.group];
            return (
              <div key={grp.group}>
                {!sidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(grp.group)}
                    className="mb-1 flex w-full items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
                  >
                    <span>{grp.group}</span>
                    <ChevronDown
                      className={cn('h-3 w-3 transition-transform', isClosed && '-rotate-90')}
                    />
                  </button>
                )}
                {!isClosed && <div className="space-y-1">{grp.items.map(renderNavLink)}</div>}
              </div>
            );
          })
        ) : (
          <div className="space-y-1">{SUPERVISOR_NAV_ITEMS.map(renderNavLink)}</div>
        )}
      </nav>

      <div className="space-y-1 border-t border-slate-800 p-2.5">
        {renderNavLink({
          label: 'Profile',
          to: profilePath,
          icon: <UserCheck className="h-4 w-4" />,
        })}
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-300 transition-colors hover:bg-red-950/60 hover:text-red-200"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!sidebarCollapsed && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 transition-all duration-200 lg:block',
          sidebarCollapsed ? 'w-16' : 'w-64'
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <TezpurLogo className="hidden h-8 w-8 sm:block" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
                All India Inter-University Archery Championship
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {user?.role === ROLES.ADMIN
                  ? 'Championship Administration Console'
                  : `University Desk — ${user?.universityName ?? 'Assigned University'}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {pendingOfflineCount > 0 && (
              <button
                type="button"
                onClick={handleReplayOfflineQueue}
                disabled={syncingOffline || !isOnline}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-200 disabled:opacity-60"
                title="Click to sync queued offline operations"
              >
                <RefreshCw className={cn('h-3 w-3', syncingOffline && 'animate-spin')} />
                <span>{pendingOfflineCount} Offline Pending</span>
              </button>
            )}

            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium',
                isOnline
                  ? 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400'
                  : 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400'
              )}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isOnline ? 'Online' : 'Offline'}</span>
            </span>

            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle dark mode"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden items-center gap-2 border-l border-slate-200 pl-3 md:flex dark:border-slate-800">
              <div className="text-right">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {user?.fullName}
                </p>
                <p className="text-[10px] font-medium text-[#F97316]">{user?.role}</p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
