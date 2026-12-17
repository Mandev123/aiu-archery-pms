import { create } from 'zustand';

interface UiState {
  sidebarCollapsed: boolean;
  mobileMenuOpen: boolean;
  darkMode: boolean;
  isOnline: boolean;
  toggleSidebar: () => void;
  setMobileMenuOpen: (open: boolean) => void;
  toggleDarkMode: () => void;
  setOnline: (online: boolean) => void;
}

function getInitialDarkMode(): boolean {
  try {
    return localStorage.getItem('aiu_pms_theme') === 'dark';
  } catch {
    return false;
  }
}

export const useUiStore = create<UiState>((set) => ({
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  darkMode: getInitialDarkMode(),
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode;
      try {
        localStorage.setItem('aiu_pms_theme', next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
      }
      return { darkMode: next };
    }),
  setOnline: (isOnline) => set({ isOnline }),
}));
