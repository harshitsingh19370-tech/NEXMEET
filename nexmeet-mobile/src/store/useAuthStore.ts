import { create } from 'zustand';
import { authApi, usersApi, workspacesApi } from '../lib/api';
import { KEYS, secureDelete, secureGet, secureSet } from '../lib/storage';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  preferred_language: string;
  role: string;
  is_active: boolean;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  industry?: string | null;
  visibility?: string;
  join_policy?: string;
  status: string;
  plan: string;
  member_count: number;
  my_role: string;
}

interface AuthState {
  user: UserProfile | null;
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  experienceMode: 'personal' | 'team';
  themeMode: 'dark' | 'light';
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setSession: (accessToken: string, refreshToken: string, user: UserProfile, mode: 'personal' | 'team') => Promise<void>;
  refreshWorkspaces: () => Promise<void>;
  setActiveWorkspace: (id: string | null) => Promise<void>;
  setThemeMode: (mode: 'dark' | 'light') => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  workspaces: [],
  activeWorkspaceId: null,
  experienceMode: 'personal',
  themeMode: 'dark',
  hydrated: false,

  hydrate: async () => {
    try {
      const [tok, mode, wsId, theme] = await Promise.all([
        secureGet(KEYS.ACCESS_TOKEN),
        secureGet(KEYS.EXPERIENCE_MODE),
        secureGet(KEYS.ACTIVE_WORKSPACE_ID),
        secureGet(KEYS.THEME_MODE),
      ]);
      if (theme === 'light' || theme === 'dark') {
        set({ themeMode: theme });
      }
      if (!tok) {
        set({ hydrated: true, user: null });
        return;
      }
      const meRes = await usersApi.me();
      const wsRes = await workspacesApi.list().catch(() => ({ data: [] }));
      const list: WorkspaceSummary[] = Array.isArray(wsRes.data) ? wsRes.data : [];
      const validWsId = wsId && list.some((w) => w.id === wsId) ? wsId : null;
      set({
        user: meRes.data,
        workspaces: list,
        activeWorkspaceId: mode === 'personal' ? null : validWsId,
        experienceMode: mode === 'team' ? 'team' : 'personal',
        hydrated: true,
      });
    } catch {
      set({ user: null, workspaces: [], hydrated: true });
    }
  },

  setSession: async (accessToken, refreshToken, user, mode) => {
    await secureSet(KEYS.ACCESS_TOKEN, accessToken);
    await secureSet(KEYS.REFRESH_TOKEN, refreshToken);
    await secureSet(KEYS.EXPERIENCE_MODE, mode);
    if (mode === 'personal') {
      await secureDelete(KEYS.ACTIVE_WORKSPACE_ID);
    }
    const wsRes = await workspacesApi.list().catch(() => ({ data: [] }));
    set({
      user,
      workspaces: Array.isArray(wsRes.data) ? wsRes.data : [],
      experienceMode: mode,
      activeWorkspaceId: mode === 'personal' ? null : get().activeWorkspaceId,
    });
  },

  refreshWorkspaces: async () => {
    const res = await workspacesApi.list();
    set({ workspaces: Array.isArray(res.data) ? res.data : [] });
  },

  setActiveWorkspace: async (id) => {
    if (id) {
      await secureSet(KEYS.ACTIVE_WORKSPACE_ID, id);
      await secureSet(KEYS.EXPERIENCE_MODE, 'team');
      set({ activeWorkspaceId: id, experienceMode: 'team' });
    } else {
      await secureDelete(KEYS.ACTIVE_WORKSPACE_ID);
      await secureSet(KEYS.EXPERIENCE_MODE, 'personal');
      set({ activeWorkspaceId: null, experienceMode: 'personal' });
    }
  },

  setThemeMode: async (mode) => {
    await secureSet(KEYS.THEME_MODE, mode);
    set({ themeMode: mode });
  },

  logout: async () => {
    await secureDelete(KEYS.ACCESS_TOKEN);
    await secureDelete(KEYS.REFRESH_TOKEN);
    await secureDelete(KEYS.ACTIVE_WORKSPACE_ID);
    set({ user: null, workspaces: [], activeWorkspaceId: null });
  },

  logoutAll: async () => {
    try {
      await authApi.logoutAll();
    } catch {
      // ignore if already expired
    }
    await get().logout();
  },
}));
