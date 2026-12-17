import { create } from 'zustand';
import type { AuthUser } from '@aiu-pms/shared';

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  offlineToken: string | null;
  initialized: boolean;
  setSession: (user: AuthUser, token: string | null, rememberMe?: boolean) => void;
  setOfflineToken: (token: string, rememberMe?: boolean) => void;
  setInitialized: (val: boolean) => void;
  clearSession: () => void;
}

const SESSION_KEY = 'aiu_pms_auth_token';
const OFFLINE_TOKEN_KEY = 'aiu_pms_offline_token';
const OFFLINE_USER_KEY = 'aiu_pms_offline_user';

function readStoredValue(key: string): string | null {
  try {
    return sessionStorage.getItem(key) || localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readCachedOfflineUser(): AuthUser | null {
  try {
    const raw = readStoredValue(OFFLINE_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    if (!parsed.sessionExpiresAt || Date.now() >= new Date(parsed.sessionExpiresAt).getTime()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: readStoredValue(SESSION_KEY),
  offlineToken: readStoredValue(OFFLINE_TOKEN_KEY),
  initialized: false,

  setSession: (user, token, rememberMe = false) => {
    try {
      const target = rememberMe ? localStorage : sessionStorage;
      const other = rememberMe ? sessionStorage : localStorage;
      if (token) {
        target.setItem(SESSION_KEY, token);
        other.removeItem(SESSION_KEY);
      }
      target.setItem(OFFLINE_USER_KEY, JSON.stringify(user));
      other.removeItem(OFFLINE_USER_KEY);
    } catch {
      // ignore storage errors
    }
    set({ user, token, initialized: true });
  },

  setOfflineToken: (offlineToken, rememberMe = false) => {
    try {
      const target = rememberMe ? localStorage : sessionStorage;
      target.setItem(OFFLINE_TOKEN_KEY, offlineToken);
    } catch {
      // ignore
    }
    set({ offlineToken });
  },

  setInitialized: (initialized) => set({ initialized }),

  clearSession: () => {
    try {
      for (const k of [SESSION_KEY, OFFLINE_TOKEN_KEY, OFFLINE_USER_KEY]) {
        localStorage.removeItem(k);
        sessionStorage.removeItem(k);
      }
    } catch {
      // ignore
    }
    set({ user: null, token: null, offlineToken: null, initialized: true });
  },
}));
