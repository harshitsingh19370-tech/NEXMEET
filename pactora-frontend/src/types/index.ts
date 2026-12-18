// Core TypeScript types for PACTORA

export interface User {
  id: string;
  name: string;
  email: string;
  preferred_language: string;
  role: string;
  workspace_id: string | null;
  created_at: string;
}

export interface Meeting {
  id: string;
  provider: string;
  meeting_url: string;
  external_meeting_id: string | null;
  title: string;
  host_user_id: string;
  status: 'pending' | 'active' | 'ended' | 'failed';
  lifecycle_state?: string;
  failure_reason?: string | null;
  consent_status: 'pending' | 'granted' | 'denied';
  target_language?: string;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
  agent?: AgentStatus;
}

export interface AgentStatus {
  agent_status: 'initializing' | 'connecting' | 'connected' | 'reconnecting' | 'gap' | 'disconnected' | 'ended';
  heartbeat_at: string | null;
  capture_gap: boolean;
  gap_start: string | null;
  gap_end: string | null;
}

export interface TranscriptSegment {
  id: string;
  sequence_no: number;
  start_time: string;
  end_time: string;
  speaker_id: string;
  speaker_name: string;
  source_language: string;
  language_detected?: string | null;
  provider_event_id?: string | null;
  source_text: string;
  translations: Record<string, string>;
  target_language?: string | null;
  translated_text?: string | null;
  translation_status?: 'pending' | 'translating' | 'completed' | 'failed';
  translation_error?: string | null;
  translation_latency_ms?: number | null;
  tts_latency_ms?: number | null;
  audio_languages?: string[];
  confidence: number;
  is_final: boolean;
  is_catchup?: boolean;
}

export interface CatchUpSummary {
  id: string;
  from_sequence: number;
  to_sequence: number;
  missed_duration_seconds: number;
  summary: string;
  topics: string[];
  decisions: string[];
  action_items: ActionItemSummary[];
  speaker_timeline: SpeakerTimelineEntry[];
  generated_at: string;
}

export interface SpeakerTimelineEntry {
  speaker: string;
  from_time: string;
  to_time: string;
  summary: string;
  topics?: string[];
}

export interface ActionItemSummary {
  title: string;
  owner?: string;
  due_date?: string;
  priority?: string;
}

export interface ActionItem {
  id: string;
  title: string;
  owner: string | null;
  due_date: string | null;
  status: 'open' | 'in_progress' | 'done';
  source_segment_ids: string[];
  created_at: string;
}

export interface MoM {
  id: string;
  meeting_id: string;
  summary: string;
  topics: string[];
  decisions: Array<{ decision: string; rationale?: string; owner?: string }>;
  action_items: ActionItemSummary[];
  is_reviewed: boolean;
  is_shared: boolean;
  generated_at: string;
}

export type AudioMode = 'original' | 'translated' | 'original_captions' | 'translated_captions';

export interface ParticipantPreference {
  id: string;
  meeting_id: string;
  user_id: string;
  audio_language: string;
  caption_language: string;
  audio_mode: AudioMode;
  original_audio_enabled: boolean;
  translated_audio_enabled: boolean;
  is_muted: boolean;
  captions_visible: boolean;
  updated_at: string;
}

export interface AudioQueueItem {
  segment_id: string;
  sequence_no: number;
  speaker_name: string;
  target_language: string;
  audio_url: string;
  total_latency_ms: number;
}

export interface MeetingRecording {
  id: string;
  meeting_id: string;
  meeting_title?: string | null;
  meeting_provider?: string | null;
  meeting_url?: string | null;
  status: 'not_started' | 'waiting_for_consent' | 'starting' | 'recording' | 'processing' | 'completed' | 'failed' | 'interrupted';
  format: string;
  quality: string;
  file_size_bytes?: number | null;
  duration_seconds?: number | null;
  participants: string[];
  started_at?: string | null;
  completed_at?: string | null;
  retention_days: number;
  error_message?: string | null;
  playback_url?: string | null;
  has_file: boolean;
  created_at: string;
  updated_at: string;
}

export interface SyncedTranscriptSegment {
  id: string;
  sequence_no: number;
  start_time: string;
  offset_seconds: number;
  speaker_id: string;
  speaker_name: string;
  source_language: string;
  source_text: string;
  translated_text?: string | null;
  target_language?: string | null;
  translations: Record<string, string>;
  confidence: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  source_segments?: TranscriptSegment[];
  has_context?: boolean;
  error?: string | null;
  structured?: {
    kind: 'tasks' | 'mom';
    title: string;
    tasks?: Array<{ title: string; owner?: string | null; due_date?: string | null; status?: string; evidence?: string }>;
    mom?: { summary: string; topics?: string[]; decisions?: any[]; action_items?: any[] };
  };
}

// WebSocket message types
export type WSMessage =
  | { type: 'session_joined'; meeting_id: string; user_id: string; agent_status: string; is_reconnect: boolean; timestamp: string }
  | { type: 'transcript_segment' } & TranscriptSegment & { is_catchup?: boolean }
  | {
      type: 'transcript_translation_updated';
      meeting_id: string;
      segment_id: string;
      id: string;
      sequence_no: number;
      translated_text: string | null;
      target_language: string;
      translations: Record<string, string>;
      translation_status: 'pending' | 'translating' | 'completed' | 'failed';
      translation_error: string | null;
    }
  | { type: 'partial_transcript'; speaker_name: string; source_text: string }
  | { type: 'agent_status'; status: AgentStatus['agent_status']; timestamp: string }
  | { type: 'heartbeat'; timestamp: string; agent_status: string }
  | { type: 'chat_answer'; message_id?: string; question: string; answer: string; source_segments: TranscriptSegment[]; has_context: boolean; error?: string | null; timestamp: string }
  | { type: 'suggestions_updated'; meeting_id: string; suggestions: string[]; updated_at?: string | null; segment_count?: number }
  | { type: 'participant_language_updated'; meeting_id: string; participant_id: string; audio_language: string; caption_language: string; audio_mode: AudioMode; timestamp: string }
  | { type: 'translation_started'; meeting_id: string; segment_id: string; target_language: string; timestamp: string }
  | { type: 'translation_completed'; meeting_id: string; segment_id: string; target_language: string; translated_text: string; latency_ms: number; timestamp: string }
  | { type: 'translation_failed'; meeting_id: string; segment_id: string; target_language: string; error: string; timestamp: string }
  | { type: 'translated_caption_received'; meeting_id: string; participant_id: string; segment_id: string; sequence_no: number; target_language: string; translated_text: string | null; translations: Record<string, string>; translation_status: 'completed' | 'failed'; translation_error?: string | null; latency_ms?: number; timestamp: string }
  | { type: 'translated_audio_ready'; meeting_id: string; participant_id: string; segment_id: string; sequence_no: number; speaker_name?: string; target_language: string; audio_url: string; total_latency_ms: number; timestamp: string }
  | { type: 'catch_up_ready' } & CatchUpSummary
  | { type: 'capture_gap'; from: string; to: string }
  | { type: 'mom_ready'; mom_id: string }
  | { type: 'moderation_alert'; [key: string]: any }
  | { type: 'participants_updated'; human_count?: number; bot_present?: boolean; provider_available?: boolean; participants: Array<{ speaker_id: string; speaker_name: string; is_present?: boolean; is_bot?: boolean }> };

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export const ELEVENLABS_AUDIO_SUPPORTED_CODES = new Set([
  'en', 'hi', 'ta', 'gu', 'bn', 'mr', 'te', 'ml', 'kn', 'pa', 'es', 'fr', 'de', 'ar', 'ja',
]);

export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', flag: '🇬🇧', audioSupported: true },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', flag: '🇮🇳', audioSupported: true },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', flag: '🇮🇳', audioSupported: true },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', flag: '🇮🇳', audioSupported: false },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', flag: '🇮🇳', audioSupported: false },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', flag: '🇮🇳', audioSupported: false },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', flag: '🇮🇳', audioSupported: false },
  { code: 'mr', name: 'Marathi', native: 'मराठी', flag: '🇮🇳', audioSupported: false },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', flag: '🇮🇳', audioSupported: true },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', flag: '🇮🇳', audioSupported: false },
  { code: 'es', name: 'Spanish', native: 'Español', flag: '🇪🇸', audioSupported: true },
  { code: 'fr', name: 'French', native: 'Français', flag: '🇫🇷', audioSupported: true },
  { code: 'de', name: 'German', native: 'Deutsch', flag: '🇩🇪', audioSupported: true },
  { code: 'ar', name: 'Arabic', native: 'العربية', flag: '🇸🇦', audioSupported: true },
  { code: 'ja', name: 'Japanese', native: '日本語', flag: '🇯🇵', audioSupported: true },
];

export const PROVIDER_DISPLAY: Record<string, { name: string; color: string; icon: string }> = {
  zoom: { name: 'Zoom', color: '#2D8CFF', icon: '🎥' },
  google_meet: { name: 'Google Meet', color: '#00897B', icon: '📹' },
  teams: { name: 'Microsoft Teams', color: '#5059C9', icon: '💼' },
  mock: { name: 'Demo Mode', color: '#6366F1', icon: '🤖' },
};
