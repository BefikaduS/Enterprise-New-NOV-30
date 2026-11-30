import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getAuthToken, setAuthToken } from '../../services/api';
import type {
  AccentPalette,
  DemoAccountOption,
  FontPairing,
  NotificationItem,
  PermissionCode,
  ScopeType,
  ThemePreference,
  UserProfile,
} from '../../types/domain';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface AppContextValue {
  user: UserProfile | null;
  loadingAuth: boolean;
  demoAccounts: DemoAccountOption[];
  route: string;
  navigate: (to: string) => void;
  theme: ThemePreference;
  setTheme: (next: ThemePreference) => void;
  accentPalette: AccentPalette;
  setAccentPalette: (next: AccentPalette) => void;
  fontPairing: FontPairing;
  setFontPairing: (next: FontPairing) => void;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  refreshUser: () => Promise<void>;
  switchDemoRole: (email: string) => Promise<void>;
  switchActiveAssignment: (payload: {
    assignmentId?: string;
    scopeType?: ScopeType;
    scopeId?: string;
  }) => Promise<void>;
  resetDemoData: () => Promise<void>;
  clearDemoData: () => Promise<void>;
  workspaceDataMode: 'demo' | 'clean';
  loginWithCredentials: (
    email: string,
    password: string
  ) => Promise<{ requiresOnboarding?: boolean; email?: string; fullName?: string }>;
  completeSessionLogin: (token: string, profile: UserProfile, landingRoute: string) => void;
  logout: () => Promise<void>;
  hasPerm: (perm: PermissionCode) => boolean;
  toasts: ToastMessage[];
  pushToast: (tone: ToastMessage['tone'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  tutorialOpen: boolean;
  setTutorialOpen: (open: boolean) => void;
  authViewMode: 'app' | 'login' | 'onboarding' | 'forgot';
  setAuthViewMode: (mode: 'app' | 'login' | 'onboarding' | 'forgot') => void;
  onboardingEmailPrefill: string;
  setOnboardingEmailPrefill: (email: string) => void;
  dataVersion: number;
  bumpDataVersion: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function applyThemeToDom(pref: ThemePreference) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldBeDark = pref === 'dark' || (pref === 'system' && prefersDark);
  if (shouldBeDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

function applyPersonalizationToDom(accent: AccentPalette, fonts: FontPairing) {
  const root = document.documentElement;
  if (accent === 'terracotta') {
    delete root.dataset.accent;
  } else {
    root.dataset.accent = accent;
  }
  root.dataset.fonts = fonts;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountOption[]>([]);
  const [workspaceDataMode, setWorkspaceDataMode] = useState<'demo' | 'clean'>('demo');
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/platform/dashboard');
  const [theme, setThemeState] = useState<ThemePreference>('light');
  const [accentPalette, setAccentPaletteState] = useState<AccentPalette>('terracotta');
  const [fontPairing, setFontPairingState] = useState<FontPairing>('editorial');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [authViewMode, setAuthViewMode] = useState<'app' | 'login' | 'onboarding' | 'forgot'>('app');
  const [onboardingEmailPrefill, setOnboardingEmailPrefill] = useState('');
  const [dataVersion, setDataVersion] = useState(0);

  const bumpDataVersion = useCallback(() => setDataVersion((v) => v + 1), []);

  const pushToast = useCallback((tone: ToastMessage['tone'], title: string, description?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, title, description }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((to: string) => {
    if (window.location.pathname + window.location.search !== to) {
      window.history.pushState({}, '', to);
    }
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // System dark mode listener
  useEffect(() => {
    applyThemeToDom(theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (theme === 'system') applyThemeToDom('system');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  // Apply accent color & font pairing to root
  useEffect(() => {
    applyPersonalizationToDom(accentPalette, fontPairing);
  }, [accentPalette, fontPairing]);

  // Global keyboard shortcuts (Cmd/Ctrl+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: NotificationItem[] }>('/notifications');
      setNotifications(res.items);
    } catch {
      // ignore if unauthenticated
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/auth/me');
      setUser(res.user);
      setThemeState(res.user.themePreference || 'light');
      if (res.user.accentPalette) setAccentPaletteState(res.user.accentPalette);
      if (res.user.fontPairing) setFontPairingState(res.user.fontPairing);
    } catch {
      // ignore
    }
  }, []);

  const switchDemoRole = useCallback(
    async (email: string) => {
      const res = await apiRequest<{ token: string; user: UserProfile; landingRoute: string }>(
        '/auth/demo-switch',
        { method: 'POST', body: { email } }
      );
      setAuthToken(res.token);
      setUser(res.user);
      setThemeState(res.user.themePreference || 'light');
      setAuthViewMode('app');
      setNotifications([]);
      navigate(res.landingRoute);
      bumpDataVersion();
      const notifs = await apiRequest<{ items: NotificationItem[] }>('/notifications').catch(() => ({ items: [] }));
      setNotifications(notifs.items);
      pushToast(
        'info',
        `Switched workspace to ${res.user.fullName}`,
        `${res.user.primaryAssignment?.scopeName || 'Platform'} scope active`
      );
    },
    [navigate, bumpDataVersion, pushToast]
  );

  /** Switches the authenticated user's active role assignment on the backend and navigates to that operation. */
  const switchActiveAssignment = useCallback(
    async (payload: { assignmentId?: string; scopeType?: ScopeType; scopeId?: string }) => {
      const res = await apiRequest<{ user: UserProfile; landingRoute: string }>(
        '/auth/switch-assignment',
        { method: 'POST', body: payload }
      );
      setUser(res.user);
      bumpDataVersion();
      navigate(res.landingRoute);
      await refreshNotifications();
      pushToast(
        'success',
        'Operation switched',
        `Active operation: ${res.user.primaryAssignment?.scopeName || res.landingRoute}`
      );
    },
    [navigate, bumpDataVersion, refreshNotifications, pushToast]
  );

  const refreshDemoAccounts = useCallback(async () => {
    try {
      const res = await apiRequest<{ accounts: DemoAccountOption[]; dataMode?: 'demo' | 'clean' }>(
        '/auth/demo-accounts'
      );
      setDemoAccounts(res.accounts);
      if (res.dataMode) setWorkspaceDataMode(res.dataMode);
      return res;
    } catch {
      return null;
    }
  }, []);

  // Boot session: restore persisted 30-day session if valid, otherwise fall back to Super Admin demo session
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const meta = await apiRequest<{ accounts: DemoAccountOption[]; dataMode?: 'demo' | 'clean' }>(
          '/auth/demo-accounts'
        );
        if (!active) return;
        setDemoAccounts(meta.accounts);
        if (meta.dataMode) setWorkspaceDataMode(meta.dataMode);

        const existingToken = getAuthToken();
        if (existingToken) {
          try {
            const me = await apiRequest<{ user: UserProfile; landingRoute: string }>('/auth/me');
            if (!active) return;
            setUser(me.user);
            setThemeState(me.user.themePreference || 'light');
            if (window.location.pathname === '/' || window.location.pathname === '') {
              navigate(me.landingRoute);
            }
            const notifs = await apiRequest<{ items: NotificationItem[] }>('/notifications').catch(() => ({ items: [] }));
            if (active) setNotifications(notifs.items);
            return;
          } catch {
            // Stored session expired or invalid — clear and fall back cleanly
            setAuthToken(null);
          }
        }

        const res = await apiRequest<{ token: string; user: UserProfile; landingRoute: string }>(
          '/auth/demo-switch',
          { method: 'POST', body: { email: 'superadmin@demo.enterprise.local' } }
        );
        if (!active) return;
        setAuthToken(res.token);
        setUser(res.user);
        setThemeState(res.user.themePreference || 'light');
        if (window.location.pathname === '/' || window.location.pathname === '') {
          navigate(res.landingRoute);
        }
        const notifs = await apiRequest<{ items: NotificationItem[] }>('/notifications').catch(() => ({ items: [] }));
        if (active) setNotifications(notifs.items);
      } catch (err) {
        console.error('Failed to bootstrap demo session', err);
      } finally {
        if (active) setLoadingAuth(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    if (dataVersion > 0) {
      refreshDemoAccounts();
    }
  }, [dataVersion, refreshDemoAccounts]);

  const setTheme = useCallback(
    (next: ThemePreference) => {
      setThemeState(next);
      applyThemeToDom(next);
      if (user) {
        apiRequest('/account/profile', { method: 'PATCH', body: { themePreference: next } }).catch(() => {});
      }
    },
    [user]
  );

  const setAccentPalette = useCallback((next: AccentPalette) => {
    setAccentPaletteState(next);
    applyPersonalizationToDom(next, fontPairing);
  }, [fontPairing]);

  const setFontPairing = useCallback((next: FontPairing) => {
    setFontPairingState(next);
    applyPersonalizationToDom(accentPalette, next);
  }, [accentPalette]);

  const resetDemoData = useCallback(async () => {
    const res = await apiRequest<{
      token: string;
      user: UserProfile;
      landingRoute: string;
      message: string;
      dataMode?: 'demo' | 'clean';
    }>('/demo/reset', { method: 'POST' });
    setAuthToken(res.token);
    setUser(res.user);
    setWorkspaceDataMode('demo');
    navigate(res.landingRoute);
    await refreshDemoAccounts();
    bumpDataVersion();
    await refreshNotifications();
    pushToast(
      'success',
      'Full demo data loaded',
      'All sample enterprises, brands, contracts, branches, menus, and logs are ready.'
    );
  }, [navigate, refreshDemoAccounts, bumpDataVersion, refreshNotifications, pushToast]);

  const clearDemoData = useCallback(async () => {
    const res = await apiRequest<{
      token: string;
      user: UserProfile;
      landingRoute: string;
      message: string;
      dataMode?: 'demo' | 'clean';
    }>('/demo/clear', { method: 'POST' });
    setAuthToken(res.token);
    setUser(res.user);
    setWorkspaceDataMode('clean');
    navigate(res.landingRoute);
    await refreshDemoAccounts();
    bumpDataVersion();
    await refreshNotifications();
    pushToast(
      'success',
      'Clean workspace ready',
      'All demo data has been cleared to 0 so you can create everything from scratch.'
    );
  }, [navigate, refreshDemoAccounts, bumpDataVersion, refreshNotifications, pushToast]);

  const loginWithCredentials = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<any>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      if (res.requiresOnboarding) {
        setOnboardingEmailPrefill(res.email);
        setAuthViewMode('onboarding');
        return { requiresOnboarding: true, email: res.email, fullName: res.fullName };
      }
      setAuthToken(res.token);
      setUser(res.user);
      setThemeState(res.user.themePreference || 'light');
      setAuthViewMode('app');
      navigate(res.landingRoute);
      bumpDataVersion();
      await refreshNotifications();
      pushToast('success', `Welcome back, ${res.user.fullName}`);
      return {};
    },
    [navigate, bumpDataVersion, refreshNotifications, pushToast]
  );

  const completeSessionLogin = useCallback(
    (token: string, profile: UserProfile, landingRoute: string) => {
      setAuthToken(token);
      setUser(profile);
      setThemeState(profile.themePreference || 'light');
      setAuthViewMode('app');
      navigate(landingRoute);
      bumpDataVersion();
      refreshNotifications();
    },
    [navigate, bumpDataVersion, refreshNotifications]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setNotifications([]);
    await refreshDemoAccounts();
    setAuthViewMode('login');
  }, [refreshDemoAccounts]);

  const hasPerm = useCallback(
    (perm: PermissionCode) => {
      if (!user) return false;
      if (user.assignments.some((a) => a.role === 'super_admin')) return true;
      return user.effectivePermissions.includes(perm);
    },
    [user]
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        user,
        loadingAuth,
        demoAccounts,
        route,
        navigate,
        theme,
        setTheme,
        accentPalette,
        setAccentPalette,
        fontPairing,
        setFontPairing,
        notifications,
        unreadCount,
        refreshNotifications,
        refreshUser,
        switchDemoRole,
        switchActiveAssignment,
        resetDemoData,
        clearDemoData,
        workspaceDataMode,
        loginWithCredentials,
        completeSessionLogin,
        logout,
        hasPerm,
        toasts,
        pushToast,
        dismissToast,
        commandOpen,
        setCommandOpen,
        tutorialOpen,
        setTutorialOpen,
        authViewMode,
        setAuthViewMode,
        onboardingEmailPrefill,
        setOnboardingEmailPrefill,
        dataVersion,
        bumpDataVersion,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
