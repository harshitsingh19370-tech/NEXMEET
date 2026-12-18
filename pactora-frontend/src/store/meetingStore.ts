import { create } from 'zustand';
import {
  TranscriptSegment, AgentStatus, CatchUpSummary, ChatMessage, ConnectionState, Meeting,
  ParticipantPreference, AudioQueueItem,
} from '@/types';

interface MeetingState {
  meeting: Meeting | null;
  segments: TranscriptSegment[];
  agentStatus: AgentStatus['agent_status'];
  connectionState: ConnectionState;
  wsConnected: boolean;
  lastHeartbeat: string | null;
  captureGap: boolean;
  chatMessages: ChatMessage[];
  catchUpSummary: CatchUpSummary | null;
  showCatchUp: boolean;
  selectedLanguage: string;
  participantPref: ParticipantPreference | null;
  audioQueue: AudioQueueItem[];
  playedSegmentIds: string[];
  lastLatencyMs: number | null;
  bridgeStatus: 'idle' | 'translating' | 'ready' | 'error';
  bridgeError: string | null;
  isAudioPlaying: boolean;
  audioVolume: number;
  dynamicSuggestions: string[];
  suggestionsUpdatedAt: string | null;
  suggestionsFresh: boolean;
  lastAcknowledgedSequence: number;
  isAgentJoining: boolean;
  lifecycleState: string;
  partialTranscript: { speaker_name: string; source_text: string } | null;

  setMeeting: (m: Meeting) => void;
  addSegment: (s: TranscriptSegment) => void;
  updateSegmentTranslation: (update: {
    id?: string;
    sequence_no?: number;
    translated_text?: string | null;
    target_language?: string;
    translations?: Record<string, string>;
    translation_status?: TranscriptSegment['translation_status'];
    translation_error?: string | null;
  }) => void;
  setSegments: (s: TranscriptSegment[]) => void;
  setAgentStatus: (status: AgentStatus['agent_status']) => void;
  setConnectionState: (state: ConnectionState) => void;
  setLastHeartbeat: (t: string) => void;
  setCaptureGap: (gap: boolean) => void;
  addChatMessage: (msg: ChatMessage) => void;
  setChatMessages: (msgs: ChatMessage[]) => void;
  clearChatMessages: () => void;
  setCatchUpSummary: (s: CatchUpSummary | null) => void;
  setShowCatchUp: (show: boolean) => void;
  setSelectedLanguage: (lang: string) => void;
  setParticipantPref: (pref: ParticipantPreference | null) => void;
  enqueueAudio: (item: AudioQueueItem) => void;
  shiftAudioQueue: () => void;
  markSegmentPlayed: (segmentId: string) => void;
  setLastLatencyMs: (ms: number | null) => void;
  setBridgeStatus: (status: 'idle' | 'translating' | 'ready' | 'error', error?: string | null) => void;
  setIsAudioPlaying: (playing: boolean) => void;
  setAudioVolume: (vol: number) => void;
  setDynamicSuggestions: (suggestions: string[], updatedAt?: string | null, markFresh?: boolean) => void;
  clearSuggestionsFresh: () => void;
  setLastAcknowledgedSequence: (seq: number) => void;
  setIsAgentJoining: (v: boolean) => void;
  setLifecycleState: (s: string) => void;
  setPartialTranscript: (p: { speaker_name: string; source_text: string } | null) => void;
  reset: () => void;
}

const initialState = {
  meeting: null,
  segments: [],
  agentStatus: 'initializing' as AgentStatus['agent_status'],
  connectionState: 'disconnected' as ConnectionState,
  wsConnected: false,
  lastHeartbeat: null,
  captureGap: false,
  chatMessages: [],
  catchUpSummary: null,
  showCatchUp: false,
  selectedLanguage: 'en',
  participantPref: null as ParticipantPreference | null,
  audioQueue: [] as AudioQueueItem[],
  playedSegmentIds: [] as string[],
  lastLatencyMs: null as number | null,
  bridgeStatus: 'idle' as 'idle' | 'translating' | 'ready' | 'error',
  bridgeError: null as string | null,
  isAudioPlaying: false,
  audioVolume: 0.9,
  dynamicSuggestions: [] as string[],
  suggestionsUpdatedAt: null as string | null,
  suggestionsFresh: false,
  lastAcknowledgedSequence: 0,
  isAgentJoining: false,
  lifecycleState: 'CREATED',
  partialTranscript: null,
};

export const useMeetingStore = create<MeetingState>((set, get) => ({
  ...initialState,
  setMeeting: (meeting) =>
    set({
      meeting,
      lifecycleState: meeting.lifecycle_state || 'CREATED',
      selectedLanguage: meeting.target_language || get().selectedLanguage || 'en',
    }),
  addSegment: (segment) => {
    const existing = get().segments;
    const idx = existing.findIndex(
      (s) => s.id === segment.id || s.sequence_no === segment.sequence_no
    );
    if (idx !== -1) {
      const updated = [...existing];
      updated[idx] = { ...updated[idx], ...segment };
      set({ segments: updated, partialTranscript: null });
      return;
    }
    const updated = [...existing, segment].sort((a, b) => a.sequence_no - b.sequence_no);
    set({ segments: updated, lastAcknowledgedSequence: segment.sequence_no, partialTranscript: null });
  },
  updateSegmentTranslation: (update) => {
    set((state) => ({
      segments: state.segments.map((s) =>
        s.id === update.id || (update.sequence_no != null && s.sequence_no === update.sequence_no)
          ? {
              ...s,
              translated_text: update.translated_text ?? s.translated_text,
              target_language: update.target_language ?? s.target_language,
              translations: update.translations ?? s.translations,
              translation_status: update.translation_status ?? s.translation_status,
              translation_error: update.translation_error !== undefined ? update.translation_error : s.translation_error,
            }
          : s
      ),
    }));
  },
  setSegments: (segments) => set({ segments }),
  setAgentStatus: (status) => set({ agentStatus: status }),
  setConnectionState: (connectionState) => set({ connectionState, wsConnected: connectionState === 'connected' }),
  setLastHeartbeat: (t) => set({ lastHeartbeat: t }),
  setCaptureGap: (captureGap) => set({ captureGap }),
  addChatMessage: (msg) => set((s) => ({ chatMessages: [...s.chatMessages, msg] })),
  setChatMessages: (chatMessages) => set({ chatMessages }),
  clearChatMessages: () => set({ chatMessages: [] }),
  setCatchUpSummary: (s) => set({ catchUpSummary: s }),
  setShowCatchUp: (show) => set({ showCatchUp: show }),
  setSelectedLanguage: (lang) => set({ selectedLanguage: lang }),
  setParticipantPref: (participantPref) =>
    set((s) => ({
      participantPref,
      selectedLanguage: participantPref?.caption_language || s.selectedLanguage,
    })),
  enqueueAudio: (item) =>
    set((s) => {
      if (
        s.playedSegmentIds.includes(item.segment_id) ||
        s.audioQueue.some((q) => q.segment_id === item.segment_id && q.target_language === item.target_language)
      ) {
        return s;
      }
      const next = [...s.audioQueue, item].sort((a, b) => a.sequence_no - b.sequence_no);
      return { audioQueue: next, lastLatencyMs: item.total_latency_ms };
    }),
  shiftAudioQueue: () => set((s) => ({ audioQueue: s.audioQueue.slice(1) })),
  markSegmentPlayed: (segmentId) =>
    set((s) => ({
      playedSegmentIds: s.playedSegmentIds.includes(segmentId)
        ? s.playedSegmentIds
        : [...s.playedSegmentIds.slice(-300), segmentId],
    })),
  setLastLatencyMs: (lastLatencyMs) => set({ lastLatencyMs }),
  setBridgeStatus: (bridgeStatus, bridgeError = null) => set({ bridgeStatus, bridgeError }),
  setIsAudioPlaying: (isAudioPlaying) => set({ isAudioPlaying }),
  setAudioVolume: (audioVolume) => set({ audioVolume }),
  setDynamicSuggestions: (dynamicSuggestions, suggestionsUpdatedAt = null, markFresh = false) =>
    set({ dynamicSuggestions, suggestionsUpdatedAt, suggestionsFresh: markFresh }),
  clearSuggestionsFresh: () => set({ suggestionsFresh: false }),
  setLastAcknowledgedSequence: (seq) => set({ lastAcknowledgedSequence: seq }),
  setIsAgentJoining: (v) => set({ isAgentJoining: v }),
  setLifecycleState: (lifecycleState) => set({ lifecycleState }),
  setPartialTranscript: (partialTranscript) => set({ partialTranscript }),
  reset: () => set(initialState),
}));
