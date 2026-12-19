import axios from 'axios';

const normalizeBaseUrl = (url: string | undefined, fallback: string) => {
  let cleaned = (url ?? '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!cleaned) return fallback;
  if (/^https?\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^(https?)\/\//i, '$1://');
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(cleaned)) {
    cleaned = fallback.startsWith('ws') ? `wss://${cleaned}` : `https://${cleaned}`;
  }
  return cleaned.replace(/\/+$/, '');
};

const BASE_URL = normalizeBaseUrl(process.env.NEXT_PUBLIC_API_URL, 'http://localhost:8000');

export const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

// Attach token from localStorage
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('access_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auto-refresh on 401
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      try {
        const refreshToken = localStorage.getItem('refresh_token');
        const { data } = await axios.post(`${BASE_URL}/api/auth/refresh`, { refresh_token: refreshToken });
        localStorage.setItem('access_token', data.access_token);
        localStorage.setItem('refresh_token', data.refresh_token);
        original.headers.Authorization = `Bearer ${data.access_token}`;
        return api(original);
      } catch {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// Auth
export const authApi = {
  register: (data: { name: string; email: string; password: string; preferred_language: string }) =>
    api.post('/api/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post('/api/auth/login', data),
  googleLogin: (data: { id_token: string }) =>
    api.post('/api/auth/google', data),
  superAdminFirebaseLogin: (data: { id_token: string; totp_code?: string }) =>
    api.post('/api/auth/super-admin/firebase', data),
  refresh: (refresh_token: string) =>
    api.post('/api/auth/refresh', { refresh_token }),
};

// Users
export const usersApi = {
  me: () => api.get('/api/users/me'),
  update: (data: { name?: string; preferred_language?: string }) =>
    api.patch('/api/users/me', data),
  activity: () => api.get('/api/users/activity'),
};

// Meetings
export const meetingsApi = {
  create: (data: {
    meeting_url: string;
    title?: string;
    description?: string;
    workspace_id?: string | null;
    meeting_type?: 'personal' | 'workspace';
    visibility?: 'private' | 'workspace' | 'restricted';
    allow_external_guests?: boolean;
    participant_user_ids?: string[];
    target_language?: string;
  }) => api.post('/api/meetings', data),
  list: (workspace_id?: string | null) =>
    api.get('/api/meetings', { params: workspace_id ? { workspace_id } : {} }),
  get: (id: string) => api.get(`/api/meetings/${id}`),
  grantConsent: (id: string) => api.post(`/api/meetings/${id}/consent`),
  updateLanguage: (id: string, target_language: string) =>
    api.patch(`/api/meetings/${id}/language`, { target_language }),
  retranslate: (id: string, target_language?: string) =>
    api.post(`/api/meetings/${id}/retranslate`, null, {
      params: target_language ? { target_language } : {},
    }),
  getPreferences: (id: string) => api.get(`/api/meetings/${id}/preferences`),
  updatePreferences: (id: string, data: {
    audio_language?: string;
    caption_language?: string;
    audio_mode?: string;
    original_audio_enabled?: boolean;
    translated_audio_enabled?: boolean;
    is_muted?: boolean;
    captions_visible?: boolean;
  }) => api.patch(`/api/meetings/${id}/preferences`, data),
  getSupportedLanguages: () => api.get('/api/meetings/languages/supported'),
  joinAgent: (id: string) => api.post(`/api/meetings/${id}/agent/join`),
  end: (id: string) => api.post(`/api/meetings/${id}/end`),
  status: (id: string) => api.get(`/api/meetings/${id}/status`),
  getParticipants: (id: string) => api.get(`/api/meetings/${id}/participants`),
  exportTranscript: (id: string, format: 'txt' | 'md' = 'txt', language?: string) =>
    api.get(`/api/meetings/${id}/transcript/export`, {
      params: { format, ...(language ? { language } : {}) },
      responseType: 'blob',
    }),
  transcript: (id: string, afterSequence?: number) =>
    api.get(`/api/meetings/${id}/transcript`, { params: afterSequence ? { after_sequence: afterSequence } : {} }),
  chat: (id: string, question: string) =>
    api.post(`/api/meetings/${id}/chat`, { question, meeting_id: id }),
  getChatHistory: (id: string) => api.get(`/api/meetings/${id}/chat`),
  clearChatHistory: (id: string) => api.delete(`/api/meetings/${id}/chat`),
  getSuggestions: (id: string, force = false) =>
    api.get(`/api/meetings/${id}/suggestions`, { params: force ? { force: true } : {} }),
  getMyTasks: (id: string) => api.get(`/api/meetings/${id}/my-tasks`),
  generateMoM: (id: string) => api.post(`/api/meetings/${id}/mom/generate`),
  getMoM: (id: string) => api.get(`/api/meetings/${id}/mom`),
  updateMoM: (id: string, data: object) => api.patch(`/api/meetings/${id}/mom`, data),
  getActionItems: (id: string) => api.get(`/api/meetings/${id}/action-items`),
  requestCatchUp: (id: string, from_sequence: number) =>
    api.post(`/api/meetings/${id}/catch-up`, { from_sequence }),
};

// Action Items
export const actionsApi = {
  update: (id: string, data: { title?: string; owner?: string; due_date?: string; status?: string }) =>
    api.patch(`/api/action-items/${id}`, data),
};

// MCP Server & Client Integrations
export const mcpApi = {
  status: () => api.get('/api/mcp/status'),
  listTokens: () => api.get('/api/mcp/tokens'),
  createToken: (data: { name: string; allow_write: boolean; expires_days?: number }) =>
    api.post('/api/mcp/tokens', data),
  revokeToken: (id: string) => api.delete(`/api/mcp/tokens/${id}`),
  listServers: () => api.get('/api/mcp/servers'),
  addServer: (data: {
    name: string;
    provider: string;
    endpoint_url: string;
    auth_type?: string;
    credentials?: Record<string, string>;
    permission_mode?: string;
  }) => api.post('/api/mcp/servers', data),
  connectServer: (id: string) => api.post(`/api/mcp/servers/${id}/connect`),
  updateServerPermissions: (id: string, permission_mode: 'read_only' | 'approval_required') =>
    api.patch(`/api/mcp/servers/${id}/permissions`, { permission_mode }),
  removeServer: (id: string) => api.delete(`/api/mcp/servers/${id}`),
  listApprovals: () => api.get('/api/mcp/approvals'),
  approveAction: (id: string) => api.post(`/api/mcp/approvals/${id}/approve`),
  rejectAction: (id: string) => api.post(`/api/mcp/approvals/${id}/reject`),
  searchWorkflow: (query: string) => api.post('/api/mcp/workflows/search', { query }),
  preMeetingWorkflow: (topic: string) => api.post('/api/mcp/workflows/pre-meeting', { topic }),
  postMeetingWorkflow: (meetingId: string) => api.post(`/api/mcp/workflows/post-meeting/${meetingId}`),
  audit: () => api.get('/api/mcp/audit'),
};

// Meeting Recordings
export const recordingsApi = {
  list: (params?: { q?: string; status?: string; workspace_id?: string; sort?: 'newest' | 'oldest'; date_from?: string; date_to?: string }) =>
    api.get('/api/recordings', { params }),
  get: (id: string) => api.get(`/api/recordings/${id}`),
  getForMeeting: (meetingId: string, sync = true) =>
    api.get(`/api/meetings/${meetingId}/recording`, { params: { sync } }),
  syncForMeeting: (meetingId: string) => api.post(`/api/meetings/${meetingId}/recording/sync`),
  delete: (id: string) => api.delete(`/api/recordings/${id}`),
};

// Security & IP Whitelisting (Superadmin)
export const securityApi = {
  getIpWhitelist: () => api.get('/api/admin/security/ip-whitelist'),
  updateMode: (mode: 'DISABLED' | 'ADMIN_ONLY' | 'FULL_SERVER') =>
    api.put('/api/admin/security/ip-whitelist/mode', { mode }),
  addIpEntry: (data: { cidr_or_ip: string; description: string; is_enabled?: boolean }) =>
    api.post('/api/admin/security/ip-whitelist/entries', data),
  updateIpEntry: (id: string, data: { description?: string; is_enabled?: boolean }) =>
    api.patch(`/api/admin/security/ip-whitelist/entries/${id}`, data),
  deleteIpEntry: (id: string) =>
    api.delete(`/api/admin/security/ip-whitelist/entries/${id}`),
  listBlockedAttempts: (limit = 50) =>
    api.get('/api/admin/security/ip-whitelist/blocked', { params: { limit } }),
  listRateLimitViolations: (limit = 50) =>
    api.get('/api/admin/rate-limits/violations', { params: { limit } }),
};

// Foul & Abusive Language Moderation
export const moderationApi = {
  getMeetingReport: (meetingId: string) =>
    api.get(`/api/meetings/${meetingId}/moderation-report`),
  getPreferences: () => api.get('/api/moderation/preferences'),
  updatePreferences: (data: {
    alerts_enabled?: boolean;
    min_alert_severity?: 'low' | 'medium' | 'high';
    confidence_threshold?: number;
  }) => api.put('/api/moderation/preferences', data),
  getAdminAnalytics: (params?: {
    q?: string;
    category?: string;
    severity?: string;
    language?: string;
    review_status?: string;
    meeting_id?: string;
    limit?: number;
  }) => api.get('/api/admin/moderation/analytics', { params }),
  reviewDetection: (id: string, review_status: 'confirmed_violation' | 'false_positive' | 'pending_review') =>
    api.patch(`/api/admin/moderation/detections/${id}/review`, { review_status }),
  listWords: (params?: { language?: string; category?: string }) =>
    api.get('/api/admin/moderation/words', { params }),
  addWord: (data: {
    term: string;
    language: string;
    category: string;
    default_severity: 'low' | 'medium' | 'high';
    is_enabled?: boolean;
  }) => api.post('/api/admin/moderation/words', data),
  updateWord: (id: string, data: Partial<{ term: string; language: string; category: string; default_severity: string; is_enabled: boolean }>) =>
    api.patch(`/api/admin/moderation/words/${id}`, data),
  deleteWord: (id: string) => api.delete(`/api/admin/moderation/words/${id}`),
};

// Interactive Task Flowchart
export const tasksApi = {
  getMyFlowchart: (params?: { meeting_id?: string; filter?: string; last_meeting?: boolean }) =>
    api.get('/api/tasks/my-flowchart', { params }),
  updateTask: (itemId: string, data: { status?: string; title?: string; description?: string; priority?: string; due_date?: string }) =>
    api.patch(`/api/action-items/${itemId}`, data),
  savePersonalNote: (itemId: string, content: string) =>
    api.put(`/api/action-items/${itemId}/notes`, { content }),
};

// Workspaces, Team Management & Invitations
export const workspacesApi = {
  create: (data: {
    name: string;
    description?: string;
    logo_url?: string;
    industry?: string;
    visibility?: 'public' | 'private';
    join_policy?: 'open' | 'approval_required' | 'invite_only';
  }) => api.post('/api/workspaces', data),
  discover: (params?: { q?: string; industry?: string }) =>
    api.get('/api/workspaces/discover', { params }),
  join: (id: string, message?: string) =>
    api.post(`/api/workspaces/${id}/join`, message ? { message } : {}),
  joinRequests: (id: string) => api.get(`/api/workspaces/${id}/join-requests`),
  reviewJoinRequest: (id: string, requestId: string, decision: 'approve' | 'reject') =>
    api.post(`/api/workspaces/${id}/join-requests/${requestId}/review`, { decision }),
  list: () => api.get('/api/workspaces'),
  get: (id: string) => api.get(`/api/workspaces/${id}`),
  update: (id: string, data: { name?: string; description?: string; logo_url?: string }) =>
    api.patch(`/api/workspaces/${id}`, data),
  delete: (id: string) => api.delete(`/api/workspaces/${id}`),
  dashboard: (id: string) => api.get(`/api/workspaces/${id}/dashboard`),
  members: (id: string) => api.get(`/api/workspaces/${id}/members`),
  updateMemberRole: (id: string, userId: string, role: string) =>
    api.patch(`/api/workspaces/${id}/members/${userId}/role`, { role }),
  removeMember: (id: string, userId: string) =>
    api.delete(`/api/workspaces/${id}/members/${userId}`),
  transferOwnership: (id: string, new_owner_user_id: string, confirm: boolean) =>
    api.post(`/api/workspaces/${id}/transfer-ownership`, { new_owner_user_id, confirm }),
  createInvitation: (id: string, data?: { role?: string; expires_in_hours?: number; max_uses?: number }) =>
    api.post(`/api/workspaces/${id}/invitations`, data || {}),
  listInvitations: (id: string) => api.get(`/api/workspaces/${id}/invitations`),
  revokeInvitation: (id: string, invitationId: string) =>
    api.delete(`/api/workspaces/${id}/invitations/${invitationId}`),
  getSettings: (id: string) => api.get(`/api/workspaces/${id}/settings`),
  updateSettings: (id: string, data: { default_meeting_visibility?: string; allow_external_guests?: boolean; auto_record?: boolean; default_language?: string }) =>
    api.patch(`/api/workspaces/${id}/settings`, data),
  getSubscription: (id: string) => api.get(`/api/workspaces/${id}/subscription`),
  getUsage: (id: string) => api.get(`/api/workspaces/${id}/usage`),
  listMeetings: (id: string) => api.get(`/api/workspaces/${id}/meetings`),
  createMeeting: (id: string, data: { meeting_url: string; title?: string; description?: string; visibility?: string; allow_external_guests?: boolean; participant_user_ids?: string[]; target_language?: string }) =>
    api.post(`/api/workspaces/${id}/meetings`, data),
};

export const invitationsApi = {
  preview: (token: string) => api.get(`/api/invitations/${token}`),
  accept: (token: string) => api.post(`/api/invitations/${token}/accept`),
};

export const subscriptionApi = {
  plans: () => api.get('/api/subscription/plans'),
};

export const superAdminApi = {
  dashboard: () => api.get('/api/super-admin/dashboard'),
  users: (q?: string) => api.get('/api/super-admin/users', { params: q ? { q } : {} }),
  updateUserStatus: (userId: string, is_active: boolean) =>
    api.patch(`/api/super-admin/users/${userId}/status`, { is_active }),
  workspaces: () => api.get('/api/super-admin/workspaces'),
  updateWorkspaceStatus: (workspaceId: string, status: 'active' | 'suspended') =>
    api.patch(`/api/super-admin/workspaces/${workspaceId}/status`, { status }),
  updatePlanLimits: (planCode: string, limits: Record<string, number | boolean>) =>
    api.patch(`/api/super-admin/plans/${planCode}`, limits),
  auditLogs: (limit = 100) => api.get('/api/super-admin/audit-logs', { params: { limit } }),
  integrationHealth: () => api.get('/api/super-admin/integrations/health'),
};

// Personal Dashboard & Notifications
export const personalApi = {
  dashboard: () => api.get('/api/personal/dashboard'),
  notifications: () => api.get('/api/notifications'),
  markRead: (id: string) => api.patch(`/api/notifications/${id}/read`),
};

// Workspace Team Chat
export const teamChatApi = {
  channels: (workspaceId: string) => api.get(`/api/workspaces/${workspaceId}/chat/channels`),
  createChannel: (
    workspaceId: string,
    data: { name: string; channel_type?: 'channel' | 'dm'; is_private?: boolean; target_user_id?: string }
  ) => api.post(`/api/workspaces/${workspaceId}/chat/channels`, data),
  messages: (workspaceId: string, channelId: string, q?: string) =>
    api.get(`/api/workspaces/${workspaceId}/chat/channels/${channelId}/messages`, { params: q ? { q } : {} }),
  sendMessage: (workspaceId: string, channelId: string, data: { content: string; attachment_url?: string; attachment_name?: string }) =>
    api.post(`/api/workspaces/${workspaceId}/chat/channels/${channelId}/messages`, data),
  editMessage: (workspaceId: string, messageId: string, content: string) =>
    api.patch(`/api/workspaces/${workspaceId}/chat/messages/${messageId}`, { content }),
  deleteMessage: (workspaceId: string, messageId: string) =>
    api.delete(`/api/workspaces/${workspaceId}/chat/messages/${messageId}`),
};

// WebSocket
const deriveWsUrl = (apiUrl: string) =>
  apiUrl.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://').replace(/\/+$/, '');

export const WS_URL = normalizeBaseUrl(
  process.env.NEXT_PUBLIC_WS_URL,
  process.env.NEXT_PUBLIC_API_URL?.trim()
    ? deriveWsUrl(process.env.NEXT_PUBLIC_API_URL.trim())
    : 'ws://localhost:8000'
);
export const getMeetingWSUrl = (meetingId: string) => `${WS_URL}/ws/meetings/${meetingId}`;
export const getWorkspaceChatWSUrl = (workspaceId: string, token: string) =>
  `${WS_URL}/ws/workspaces/${workspaceId}/chat?token=${encodeURIComponent(token)}`;
