'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { workspacesApi } from '@/lib/api';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  logo_url?: string | null;
  owner_id?: string | null;
  status: string;
  plan: string;
  member_count: number;
  my_role: 'WORKSPACE_OWNER' | 'WORKSPACE_ADMIN' | 'TEAM_MEMBER' | string;
  created_at: string;
}

interface WorkspaceContextValue {
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  activeWorkspace: WorkspaceSummary | null;
  loadingWorkspaces: boolean;
  setActiveWorkspaceId: (id: string | null) => void;
  refreshWorkspaces: () => Promise<void>;
}

const STORAGE_KEY = 'nexmeet_active_workspace_id';

const WorkspaceContext = createContext<WorkspaceContextValue>({
  workspaces: [],
  activeWorkspaceId: null,
  activeWorkspace: null,
  loadingWorkspaces: false,
  setActiveWorkspaceId: () => {},
  refreshWorkspaces: async () => {},
});

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveIdState] = useState<string | null>(null);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(false);

  const refreshWorkspaces = useCallback(async () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
    if (!token) {
      setWorkspaces([]);
      return;
    }
    setLoadingWorkspaces(true);
    try {
      const { data } = await workspacesApi.list();
      const list: WorkspaceSummary[] = Array.isArray(data) ? data : [];
      setWorkspaces(list);
      const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      if (saved && list.some((w) => w.id === saved)) {
        setActiveIdState(saved);
      } else if (saved && !list.some((w) => w.id === saved)) {
        localStorage.removeItem(STORAGE_KEY);
        setActiveIdState(null);
      }
    } catch {
      // ignore when unauthenticated
    } finally {
      setLoadingWorkspaces(false);
    }
  }, []);

  useEffect(() => {
    refreshWorkspaces();
  }, [refreshWorkspaces]);

  const setActiveWorkspaceId = useCallback((id: string | null) => {
    setActiveIdState(id);
    if (typeof window !== 'undefined') {
      if (id) localStorage.setItem(STORAGE_KEY, id);
      else localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || null;

  return (
    <WorkspaceContext.Provider
      value={{
        workspaces,
        activeWorkspaceId,
        activeWorkspace,
        loadingWorkspaces,
        setActiveWorkspaceId,
        refreshWorkspaces,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  return useContext(WorkspaceContext);
}
