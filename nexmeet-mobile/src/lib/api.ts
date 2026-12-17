import axios from 'axios';
import Constants from 'expo-constants';
import { KEYS, secureDelete, secureGet, secureSet } from './storage';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiUrl as string) ||
  'http://localhost:8000';

export const WS_URL =
  process.env.EXPO_PUBLIC_WS_URL ||
  (Constants.expoConfig?.extra?.wsUrl as string) ||
  API_URL.replace(/^http/, 'ws');

export const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

api.interceptors.request.use(async (config) => {
  const token = await secureGet(KEYS.ACCESS_TOKEN);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && original && !original._retry) {
      original._retry = true;
      try {
        const refreshToken = await secureGet(KEYS.REFRESH_TOKEN);
        if (!refreshToken) throw new Error('No refresh token');
        const { data } = await axios.post(`${API_URL}/api/auth/refresh`, {
          refresh_token: refreshToken,
        });
        await secureSet(KEYS.ACCESS_TOKEN, data.access_token);
        await secureSet(KEYS.REFRESH_TOKEN, data.refresh_token);
        original.headers.Authorization = `Bearer ${data.access_token}`;
        return api(original);
      } catch {
        await secureDelete(KEYS.ACCESS_TOKEN);
        await secureDelete(KEYS.REFRESH_TOKEN);
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (data: { name: string; email: string; password: string; preferred_language: string }) =>
    api.post('/api/auth/register', data),
  login: (data: { email: string; password: string; totp_code?: string }) =>
    api.post('/api/auth/login', data),
  logoutAll: () => api.post('/api/auth/logout-all'),
};

export const usersApi = {
  me: () => api.get('/api/users/me'),
  update: (data: { name?: string; preferred_language?: string }) => api.patch('/api/users/me', data),
};

export const personalApi = {
  dashboard: () => api.get('/api/personal/dashboard'),
  notifications: () => api.get('/api/notifications'),
  markRead: (id: string) => api.patch(`/api/notifications/${id}/read`),
};

export const workspacesApi = {
  list: () => api.get('/api/workspaces'),
  create: (data: {
    name: string;
    description?: string;
    industry?: string;
    visibility?: 'public' | 'private';
    join_policy?: 'open' | 'approval_required' | 'invite_only';
  }) => api.post('/api/workspaces', data),
  discover: (params?: { q?: string; industry?: string }) => api.get('/api/workspaces/discover', { params }),
  join: (id: string, message?: string) => api.post(`/api/workspaces/${id}/join`, message ? { message } : {}),
  dashboard: (id: string) => api.get(`/api/workspaces/${id}/dashboard`),
  members: (id: string) => api.get(`/api/workspaces/${id}/members`),
  updateMemberRole: (id: string, userId: string, role: string) =>
    api.patch(`/api/workspaces/${id}/members/${userId}/role`, { role }),
  removeMember: (id: string, userId: string) => api.delete(`/api/workspaces/${id}/members/${userId}`),
  createInvitation: (id: string, data?: { role?: string; expires_in_hours?: number; max_uses?: number }) =>
    api.post(`/api/workspaces/${id}/invitations`, data || {}),
  listInvitations: (id: string) => api.get(`/api/workspaces/${id}/invitations`),
  revokeInvitation: (id: string, invitationId: string) =>
    api.delete(`/api/workspaces/${id}/invitations/${invitationId}`),
  joinRequests: (id: string) => api.get(`/api/workspaces/${id}/join-requests`),
  reviewJoinRequest: (id: string, requestId: string, decision: 'approve' | 'reject') =>
    api.post(`/api/workspaces/${id}/join-requests/${requestId}/review`, { decision }),
  getSubscription: (id: string) => api.get(`/api/workspaces/${id}/subscription`),
  getUsage: (id: string) => api.get(`/api/workspaces/${id}/usage`),
};

export const invitationsApi = {
  preview: (token: string) => api.get(`/api/invitations/${token}`),
  accept: (token: string) => api.post(`/api/invitations/${token}/accept`),
};

export const teamChatApi = {
  channels: (workspaceId: string) => api.get(`/api/workspaces/${workspaceId}/chat/channels`),
  createChannel: (
    workspaceId: string,
    data: { name: string; channel_type?: 'channel' | 'dm'; is_private?: boolean; target_user_id?: string }
  ) => api.post(`/api/workspaces/${workspaceId}/chat/channels`, data),
  messages: (workspaceId: string, channelId: string, q?: string) =>
    api.get(`/api/workspaces/${workspaceId}/chat/channels/${channelId}/messages`, { params: q ? { q } : {} }),
  sendMessage: (workspaceId: string, channelId: string, content: string) =>
    api.post(`/api/workspaces/${workspaceId}/chat/channels/${channelId}/messages`, { content }),
};

export const meetingsApi = {
  list: (workspace_id?: string | null) =>
    api.get('/api/meetings', { params: workspace_id ? { workspace_id } : {} }),
  get: (id: string) => api.get(`/api/meetings/${id}`),
  create: (data: {
    meeting_url: string;
    title?: string;
    description?: string;
    workspace_id?: string | null;
    meeting_type?: 'personal' | 'workspace';
    visibility?: 'private' | 'workspace' | 'restricted';
    participant_user_ids?: string[];
    target_language?: string;
  }) => api.post('/api/meetings', data),
  grantConsent: (id: string) => api.post(`/api/meetings/${id}/consent`),
  joinAgent: (id: string) => api.post(`/api/meetings/${id}/agent/join`),
  end: (id: string) => api.post(`/api/meetings/${id}/end`),
  status: (id: string) => api.get(`/api/meetings/${id}/status`),
  participants: (id: string) => api.get(`/api/meetings/${id}/participants`),
  transcript: (id: string) => api.get(`/api/meetings/${id}/transcript`),
  exportTranscriptUrl: (id: string, format: 'txt' | 'md' = 'txt', language?: string) =>
    `${API_URL}/api/meetings/${id}/transcript/export?format=${format}${language ? `&language=${language}` : ''}`,
  updatePreferences: (id: string, data: { audio_language?: string; caption_language?: string; translated_audio_enabled?: boolean }) =>
    api.patch(`/api/meetings/${id}/preferences`, data),
  chat: (id: string, question: string) => api.post(`/api/meetings/${id}/chat`, { question, meeting_id: id }),
  chatHistory: (id: string) => api.get(`/api/meetings/${id}/chat`),
  suggestions: (id: string) => api.get(`/api/meetings/${id}/suggestions`),
  generateMom: (id: string) => api.post(`/api/meetings/${id}/mom/generate`),
  getMom: (id: string) => api.get(`/api/meetings/${id}/mom`),
  actionItems: (id: string) => api.get(`/api/meetings/${id}/action-items`),
  uploadInPersonAudio: (id: string, formData: FormData) =>
    api.post(`/api/meetings/${id}/in-person/audio`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 45000,
    }),
};

export const recordingsApi = {
  list: (params?: { workspace_id?: string; q?: string }) => api.get('/api/recordings', { params }),
  get: (id: string) => api.get(`/api/recordings/${id}`),
};

export const speechApi = {
  status: () => api.get('/api/speech/status'),
  ttsUrl: () => `${API_URL}/api/speech/tts`,
};

export const tasksApi = {
  flowchart: () => api.get('/api/tasks/my-flowchart'),
  update: (id: string, status: string) => api.patch(`/api/action-items/${id}`, { status }),
};

export const superAdminApi = {
  dashboard: () => api.get('/api/super-admin/dashboard'),
  users: () => api.get('/api/super-admin/users'),
  workspaces: () => api.get('/api/super-admin/workspaces'),
  auditLogs: () => api.get('/api/super-admin/audit-logs'),
  updateWorkspaceStatus: (id: string, status: 'active' | 'suspended') =>
    api.patch(`/api/super-admin/workspaces/${id}/status`, { status }),
  updateUserStatus: (id: string, is_active: boolean) =>
    api.patch(`/api/super-admin/users/${id}/status`, { is_active }),
};

export const mobileApi = {
  registerPushToken: (platform: 'ios' | 'android', expo_push_token: string, device_name?: string) =>
    api.post('/api/mobile/push-tokens', { platform, expo_push_token, device_name }),
  revokePushToken: (expo_push_token: string) =>
    api.delete('/api/mobile/push-tokens', { params: { expo_push_token } }),
};

export const getMeetingWSUrl = (meetingId: string) => `${WS_URL}/ws/meetings/${meetingId}`;
export const getWorkspaceChatWSUrl = (workspaceId: string, token: string) =>
  `${WS_URL}/ws/workspaces/${workspaceId}/chat?token=${encodeURIComponent(token)}`;
