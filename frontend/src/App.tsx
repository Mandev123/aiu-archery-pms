import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { ROLES, type AuthUser, type UserRole } from '@aiu-pms/shared';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { Skeleton } from '@/components/ui/primitives';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { apiRequest } from '@/services/apiClient';
import { readCachedOfflineUser, useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

// Lazy-loaded pages for optimal code splitting
const AdminDashboardPage = lazy(() =>
  import('@/pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const UniversitiesPage = lazy(() =>
  import('@/pages/admin/UniversitiesPage').then((m) => ({ default: m.UniversitiesPage }))
);
const SupervisorsPage = lazy(() =>
  import('@/pages/admin/SupervisorsPage').then((m) => ({ default: m.SupervisorsPage }))
);
const HostelsPage = lazy(() =>
  import('@/pages/admin/HostelsPage').then((m) => ({ default: m.HostelsPage }))
);
const RoomsBedsPage = lazy(() =>
  import('@/pages/admin/RoomsBedsPage').then((m) => ({ default: m.RoomsBedsPage }))
);
const AllocationsPage = lazy(() =>
  import('@/pages/admin/AllocationsPage').then((m) => ({ default: m.AllocationsPage }))
);
const ReportsPage = lazy(() =>
  import('@/pages/admin/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const AuditLogsPage = lazy(() =>
  import('@/pages/admin/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);
const SyncDashboardPage = lazy(() =>
  import('@/pages/admin/SyncDashboardPage').then((m) => ({ default: m.SyncDashboardPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const SupervisorDashboardPage = lazy(() =>
  import('@/pages/supervisor/SupervisorDashboardPage').then((m) => ({
    default: m.SupervisorDashboardPage,
  }))
);
const RegisterParticipantPage = lazy(() =>
  import('@/pages/common/RegisterParticipantPage').then((m) => ({
    default: m.RegisterParticipantPage,
  }))
);
const ParticipantsPage = lazy(() =>
  import('@/pages/common/ParticipantsPage').then((m) => ({ default: m.ParticipantsPage }))
);
const CheckInPage = lazy(() =>
  import('@/pages/common/CheckInPage').then((m) => ({ default: m.CheckInPage }))
);
const CheckOutPage = lazy(() =>
  import('@/pages/common/CheckOutPage').then((m) => ({ default: m.CheckOutPage }))
);
const InventoryPage = lazy(() =>
  import('@/pages/common/InventoryPage').then((m) => ({ default: m.InventoryPage }))
);
const MaterialTransactionsPage = lazy(() =>
  import('@/pages/common/MaterialTransactionsPage').then((m) => ({
    default: m.MaterialTransactionsPage,
  }))
);
const CorrectionsPage = lazy(() =>
  import('@/pages/common/CorrectionsPage').then((m) => ({ default: m.CorrectionsPage }))
);
const ProfilePage = lazy(() =>
  import('@/pages/common/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function PageLoader(): JSX.Element {
  return (
    <div className="space-y-4 p-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function ProtectedRoute({
  allowedRole,
  children,
}: {
  allowedRole: UserRole;
  children: React.ReactNode;
}): JSX.Element {
  const { user, initialized } = useAuthStore();
  if (!initialized) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== allowedRole) {
    return (
      <Navigate
        to={user.role === ROLES.ADMIN ? '/admin/dashboard' : '/supervisor/dashboard'}
        replace
      />
    );
  }
  return <>{children}</>;
}

function RootRedirect(): JSX.Element {
  const { user, initialized } = useAuthStore();
  if (!initialized) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <Navigate
      to={user.role === ROLES.ADMIN ? '/admin/dashboard' : '/supervisor/dashboard'}
      replace
    />
  );
}

function AppBootstrap(): JSX.Element {
  const { token, offlineToken, setSession, clearSession, setInitialized } = useAuthStore();
  const { darkMode, setOnline } = useUiStore();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [setOnline]);

  useEffect(() => {
    if (!token) {
      setInitialized(true);
      return;
    }
    apiRequest<AuthUser>('/auth/me')
      .then((user) => setSession(user, token))
      .catch(() => {
        // When offline, preserve time-limited offline session if signed offlineToken exists and hasn't expired
        if (!navigator.onLine && offlineToken) {
          const cached = readCachedOfflineUser();
          if (cached) {
            setSession({ ...cached, authMode: 'offline' }, offlineToken);
            return;
          }
        }
        clearSession();
      });
  }, [token, offlineToken, setSession, clearSession, setInitialized]);

  return (
    <BrowserRouter>
      <ErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<LoginPage />} />

            {/* Admin Routes */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRole={ROLES.ADMIN}>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<AdminDashboardPage />} />
              <Route path="universities" element={<UniversitiesPage />} />
              <Route path="supervisors" element={<SupervisorsPage />} />
              <Route path="participants" element={<ParticipantsPage />} />
              <Route path="register-participant" element={<RegisterParticipantPage />} />
              <Route path="hostels" element={<HostelsPage />} />
              <Route path="rooms-beds" element={<RoomsBedsPage />} />
              <Route path="allocations" element={<AllocationsPage />} />
              <Route path="check-in" element={<CheckInPage />} />
              <Route path="check-out" element={<CheckOutPage />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="material-transactions" element={<MaterialTransactionsPage />} />
              <Route path="corrections" element={<CorrectionsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="audit-logs" element={<AuditLogsPage />} />
              <Route path="sync" element={<SyncDashboardPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>

            {/* Supervisor Routes */}
            <Route
              path="/supervisor"
              element={
                <ProtectedRoute allowedRole={ROLES.SUPERVISOR}>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<SupervisorDashboardPage />} />
              <Route path="register-participant" element={<RegisterParticipantPage />} />
              <Route path="participants" element={<ParticipantsPage />} />
              <Route path="check-in" element={<CheckInPage />} />
              <Route path="check-out" element={<CheckOutPage />} />
              <Route path="materials" element={<InventoryPage />} />
              <Route path="corrections" element={<CorrectionsPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}

export function App(): JSX.Element {
  return (
    <QueryClientProvider client={queryClient}>
      <AppBootstrap />
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  );
}

export default App;
