import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
  User,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROLES, type AuthUser } from '@aiu-pms/shared';
import { TezpurLogo } from '@/components/common/Logos';
import { Button, Input, Label, Modal } from '@/components/ui/primitives';
import { ApiClientError, apiRequest } from '@/services/apiClient';
import {
  isFirebaseWebConfigured,
  sendFirebaseResetEmail,
  signInWithFirebase,
} from '@/services/firebaseClient';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

export function LoginPage(): JSX.Element {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const setOfflineToken = useAuthStore((s) => s.setOfflineToken);
  const isOnline = useUiStore((s) => s.isOnline);

  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Sign In state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create Account state
  const [regForm, setRegForm] = useState({
    fullName: '',
    email: '',
    contactNumber: '',
    password: '',
    confirmPassword: '',
  });
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Forgot Password state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('Please enter your official email and password.');
      return;
    }

    setLoading(true);
    try {
      let result: { token: string; user: AuthUser } | null = null;

      if (isOnline && isFirebaseWebConfigured()) {
        try {
          const idToken = await signInWithFirebase(email.trim(), password, rememberMe);
          if (idToken) {
            result = await apiRequest<{ token: string; user: AuthUser }>('/auth/firebase-exchange', {
              method: 'POST',
              body: JSON.stringify({ idToken, rememberMe }),
            });
          }
        } catch (fbErr) {
          if (fbErr instanceof ApiClientError && fbErr.status === 403) {
            throw fbErr;
          }
        }
      }

      if (!result) {
        result = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password, rememberMe }),
        });
      }

      setSession(result.user, result.token, rememberMe);

      apiRequest<{ offlineToken: string }>('/auth/offline-token', {
        method: 'POST',
        headers: { Authorization: `Bearer ${result.token}` },
      })
        .then((res) => setOfflineToken(res.offlineToken, rememberMe))
        .catch(() => undefined);

      toast.success(`Welcome, ${result.user.fullName}`);
      navigate(
        result.user.role === ROLES.ADMIN ? '/admin/dashboard' : '/supervisor/dashboard',
        { replace: true }
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to sign in. Verify your credentials.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (regForm.password !== regForm.confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (regForm.password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    setLoading(true);
    try {
      const result = await apiRequest<{ token: string; user: AuthUser }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regForm.fullName.trim(),
          email: regForm.email.trim(),
          contactNumber: regForm.contactNumber.trim(),
          password: regForm.password,
        }),
      });

      setSession(result.user, result.token, true);
      toast.success(`Account created! Welcome, ${result.user.fullName}`);
      navigate('/supervisor/dashboard', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create account.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) return;
    setResetSubmitting(true);
    try {
      if (isFirebaseWebConfigured() && isOnline) {
        await sendFirebaseResetEmail(resetEmail.trim()).catch(() => undefined);
      }
      const res = await apiRequest<{ message: string }>('/auth/password-reset-request', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail.trim() }),
      });
      toast.success(res.message);
      setForgotOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to initiate reset');
    } finally {
      setResetSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#F8FAFC] px-4 py-8 dark:bg-slate-950">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          AIU-PMS Portal
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
            isOnline
              ? 'bg-green-100 text-[#16A34A] dark:bg-green-950 dark:text-green-400'
              : 'bg-red-100 text-[#DC2626] dark:bg-red-950 dark:text-red-400'
          }`}
        >
          {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {isOnline ? 'Online' : 'Offline Mode'}
        </span>
      </div>

      <div className="mx-auto my-6 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-lg sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        {/* Institutional Header (provided logo only) */}
        <div className="mb-6 flex flex-col items-center text-center">
          <TezpurLogo className="mb-3 h-16 w-16" />
          <span className="rounded-full bg-[#0F172A] px-3 py-0.5 text-[11px] font-bold tracking-wider text-white dark:bg-orange-600">
            AIU-PMS
          </span>
          <h1 className="mt-2 font-heading text-xl font-bold text-[#0F172A] dark:text-white">
            All India Inter-University Archery Championship
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            Hosted by Tezpur University • Participant Management System
          </p>
        </div>

        {/* Mode Switch: Sign In / Create Account */}
        <div className="mb-5 grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-800/50">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
              mode === 'login'
                ? 'bg-[#0F172A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
              mode === 'register'
                ? 'bg-[#F97316] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Create Account
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626] dark:border-red-900 dark:bg-red-950/40"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <Label htmlFor="login-email" required>
                Official Email / Username
              </Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="admin@tezu.ernet.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <Label htmlFor="login-password" required>
                Password
              </Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-2.5 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="flex cursor-pointer items-center gap-2 text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0F172A] focus:ring-[#F97316]"
                />
                <span>Remember me on this terminal</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setResetEmail(email);
                  setForgotOpen(true);
                }}
                className="font-medium text-[#F97316] hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <Button type="submit" variant="primary" className="w-full" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In to AIU-PMS'}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleCreateAccount} className="space-y-3.5">
            <div>
              <Label htmlFor="reg-name" required>
                Full Name
              </Label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="reg-name"
                  placeholder="Enter your full name"
                  value={regForm.fullName}
                  onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <Label htmlFor="reg-email" required>
                Email Address
              </Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="reg-email"
                  type="email"
                  placeholder="supervisor@university.edu"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <Label htmlFor="reg-phone" required>
                Contact Number
              </Label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="reg-phone"
                  type="tel"
                  placeholder="+91-9876543210"
                  value={regForm.contactNumber}
                  onChange={(e) => setRegForm({ ...regForm, contactNumber: e.target.value })}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="reg-pass" required>
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="reg-pass"
                    type={showRegPassword ? 'text' : 'password'}
                    minLength={8}
                    placeholder="Min 8 chars"
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    className="pr-9"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((v) => !v)}
                    className="absolute right-2 top-2.5 rounded p-1 text-slate-400 hover:text-slate-700"
                    aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                  >
                    {showRegPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
              <div>
                <Label htmlFor="reg-confirm" required>
                  Confirm Password
                </Label>
                <Input
                  id="reg-confirm"
                  type={showRegPassword ? 'text' : 'password'}
                  minLength={8}
                  placeholder="Re-enter password"
                  value={regForm.confirmPassword}
                  onChange={(e) => setRegForm({ ...regForm, confirmPassword: e.target.value })}
                  required
                />
              </div>
            </div>

            <Button type="submit" variant="accent" className="w-full" disabled={loading}>
              <UserPlus className="h-4 w-4" />
              {loading ? 'Creating Account...' : 'Create Account'}
            </Button>
          </form>
        )}
      </div>

      <footer className="text-center text-xs text-slate-500">
        © {new Date().getFullYear()} Tezpur University — All India Inter-University Archery
        Championship
      </footer>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Reset Account Password"
        subtitle="Enter your registered administrative or supervisor email address."
      >
        <form onSubmit={handleForgotPassword} className="space-y-4">
          <div>
            <Label htmlFor="reset-email" required>
              Registered Email Address
            </Label>
            <Input
              id="reset-email"
              type="email"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="supervisor@university.edu"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setForgotOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={resetSubmitting}>
              {resetSubmitting ? 'Submitting...' : 'Request Reset'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
