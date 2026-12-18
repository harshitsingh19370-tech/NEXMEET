'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Wifi,
  WifiOff,
  Loader2,
  Bot,
  Send,
  ChevronDown,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Users,
  X,
  MessageSquare,
  FileText,
  ArrowDown,
  Globe,
  Zap,
  Mic,
  MicOff,
  Volume2,
  Video,
  RefreshCw,
  Play,
} from 'lucide-react';

import { meetingsApi, recordingsApi, moderationApi } from '@/lib/api';
import { useMeetingStore } from '@/store/meetingStore';
import { useAuthStore } from '@/store/authStore';
import { useMeetingWebSocket } from '@/hooks/useMeetingWebSocket';
import { LanguageBridgePanel } from '@/components/meeting/LanguageBridgePanel';
import { TaskFlowchart } from '@/components/meeting/TaskFlowchart';
import {
  TranscriptSegment,
  ChatMessage,
  ELEVENLABS_AUDIO_SUPPORTED_CODES,
  SUPPORTED_LANGUAGES,
  PROVIDER_DISPLAY,
  CatchUpSummary,
  Meeting,
  MeetingRecording,
} from '@/types';

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseUtcMs(iso: string): number {
  if (!iso) return Date.now();
  const hasTz = iso.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(iso);
  return new Date(hasTz ? iso : iso + 'Z').getTime();
}

function formatDuration(startIso: string | null): string {
  if (!startIso) return '00:00';
  const diff = Math.max(0, Math.floor((Date.now() - parseUtcMs(startIso)) / 1000));
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTime(iso: string): string {
  return new Date(parseUtcMs(iso)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatMinutes(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  return `${Math.round(seconds / 60)}m`;
}

const SPEAKER_COLORS = [
  '#D4AF37', '#10B981', '#F59E0B', '#EC4899', '#3B82F6',
  '#EAB308', '#14B8A6', '#F97316', '#06B6D4', '#84CC16',
];

function getSpeakerColor(name: string, map: React.MutableRefObject<Map<string, string>>): string {
  if (map.current.has(name)) return map.current.get(name)!;
  const color = SPEAKER_COLORS[map.current.size % SPEAKER_COLORS.length];
  map.current.set(name, color);
  return color;
}

function SpeakerAvatar({ name, color, size = 'sm' }: { name: string; color: string; size?: 'sm' | 'md' }) {
  const initials = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const cls = size === 'sm' ? 'w-7 h-7 text-xs' : 'w-9 h-9 text-sm';
  return (
    <div className={`${cls} rounded-full flex items-center justify-center font-bold shrink-0`} style={{ backgroundColor: color + '33', color }}>
      {initials}
    </div>
  );
}

// ── AgentStatusBar ─────────────────────────────────────────────────────────────

function AgentStatusBar({ agentStatus, lastHeartbeat, captureGap }: {
  agentStatus: string;
  lastHeartbeat: string | null;
  captureGap: boolean;
}) {
  const isHeartbeatRecent = lastHeartbeat
    ? (Date.now() - parseUtcMs(lastHeartbeat)) < 30_000
    : false;

  const reallyConnected = agentStatus === 'connected' && isHeartbeatRecent;

  let dotClass = '';
  let label = '';
  let icon: React.ReactNode = null;

  if (captureGap) {
    dotClass = 'bg-orange-400';
    label = '⚠ Capture Gap';
    icon = <AlertTriangle className="w-3.5 h-3.5 text-orange-400" />;
  } else if (reallyConnected) {
    dotClass = 'bg-emerald-400 animate-pulse';
    label = 'AI Agent Active';
    icon = <Bot className="w-3.5 h-3.5 text-emerald-400" />;
  } else if (agentStatus === 'connecting' || agentStatus === 'initializing') {
    dotClass = 'bg-yellow-400 animate-spin';
    label = 'Connecting…';
    icon = <Loader2 className="w-3.5 h-3.5 text-yellow-400 animate-spin" />;
  } else if (agentStatus === 'reconnecting') {
    dotClass = 'bg-yellow-400 animate-pulse';
    label = 'Reconnecting…';
    icon = <Loader2 className="w-3.5 h-3.5 text-yellow-400 animate-spin" />;
  } else {
    dotClass = 'bg-red-400';
    label = 'Agent Disconnected';
    icon = <WifiOff className="w-3.5 h-3.5 text-red-400" />;
  }

  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border ${
      captureGap ? 'bg-orange-500/10 border-orange-500/30 text-orange-300' :
      reallyConnected ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' :
      agentStatus === 'disconnected' ? 'bg-red-500/10 border-red-500/30 text-red-300' :
      'bg-yellow-500/10 border-yellow-500/30 text-yellow-300'
    }`}>
      <div className={`w-2 h-2 rounded-full ${dotClass}`} />
      {icon}
      <span>{label}</span>
    </div>
  );
}

// ── TranscriptSegmentCard ─────────────────────────────────────────────────────

function TranscriptSegmentCard({
  meetingId,
  segment,
  color,
  selectedLanguage,
  highlighted,
}: {
  meetingId: string;
  segment: TranscriptSegment;
  color: string;
  selectedLanguage: string;
  highlighted?: boolean;
}) {
  const [playingSeg, setPlayingSeg] = useState(false);
  const isLowConfidence = segment.confidence < 0.7;
  const srcLang = (segment.source_language || 'en').split('-')[0].toLowerCase();
  const tgtLang = (selectedLanguage || 'en').split('-')[0].toLowerCase();
  const translated =
    segment.translations?.[tgtLang] ||
    (segment.target_language === tgtLang ? segment.translated_text : null);
  const needsTranslation = tgtLang !== srcLang;
  const translationStatus = segment.translation_status || (translated ? 'completed' : 'pending');
  const canPlayAudio = needsTranslation && Boolean(translated) && ELEVENLABS_AUDIO_SUPPORTED_CODES.has(tgtLang);

  async function handlePlaySegmentAudio() {
    if (playingSeg) return;
    setPlayingSeg(true);
    try {
      const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
      const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
      const res = await fetch(`${base}/api/meetings/${meetingId}/segments/${segment.id}/audio?lang=${tgtLang}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Audio HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = useMeetingStore.getState().audioVolume;
      audio.onended = () => { URL.revokeObjectURL(url); setPlayingSeg(false); };
      audio.onerror = () => { URL.revokeObjectURL(url); setPlayingSeg(false); };
      await audio.play();
    } catch (e) {
      console.error('Segment audio playback failed:', e);
      setPlayingSeg(false);
    }
  }

  return (
    <motion.div
      id={`segment-${segment.id}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`group relative flex gap-3 px-4 py-3 rounded-xl transition-colors hover:bg-[#1C1810]/40 ${
        highlighted ? 'ring-1 ring-amber-400 bg-amber-500/15' :
        segment.is_catchup ? 'border border-amber-500/20 bg-amber-500/5' : ''
      }`}
    >
      {/* Catch-up badge */}
      {segment.is_catchup && (
        <span className="absolute top-2 right-3 text-[10px] font-semibold uppercase tracking-wider text-amber-400 bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-500/30">
          Catch-up
        </span>
      )}

      <div className="flex flex-col items-center gap-1 pt-0.5">
        <SpeakerAvatar name={segment.speaker_name} color={color} size="sm" />
        <span className="text-[10px] text-slate-600">{formatTime(segment.start_time)}</span>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-1">
          <span className="text-xs font-semibold" style={{ color }}>{segment.speaker_name || 'Unknown speaker'}</span>
          <span className="text-[10px] text-slate-500 uppercase">{srcLang}</span>
          {!segment.is_final && (
            <span className="text-[10px] text-slate-500 italic">typing…</span>
          )}
          {isLowConfidence && (
            <span className="text-[10px] text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded-full border border-amber-500/20 font-medium">
              uncertain
            </span>
          )}
        </div>
        <p className={`text-sm leading-relaxed ${isLowConfidence ? 'text-slate-500' : 'text-slate-200'}`}>
          {segment.source_text}
        </p>
        {needsTranslation && (
          <div className="mt-1.5 space-y-1">
            {translated ? (
              <div className="flex items-start gap-1.5">
                <span className="text-[10px] text-amber-400/80 uppercase tracking-wider mt-0.5 shrink-0 font-semibold">
                  {tgtLang}
                </span>
                <p className="text-xs text-amber-100/85 leading-relaxed flex-1">
                  {translated}
                </p>
                {canPlayAudio && (
                  <button
                    onClick={handlePlaySegmentAudio}
                    disabled={playingSeg}
                    title={`Play ${tgtLang.toUpperCase()} ElevenLabs audio`}
                    className="shrink-0 p-1 rounded-md bg-amber-500/10 hover:bg-amber-500/25 border border-amber-500/25 text-amber-300 transition-colors disabled:opacity-50"
                  >
                    {playingSeg ? <Loader2 className="w-3 h-3 animate-spin" /> : <Volume2 className="w-3 h-3" />}
                  </button>
                )}
              </div>
            ) : translationStatus === 'translating' || translationStatus === 'pending' ? (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-400/70 italic">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Translating to {tgtLang.toUpperCase()}…</span>
              </div>
            ) : translationStatus === 'failed' ? (
              <div
                className="flex items-center gap-1.5 text-[11px] text-amber-400/75 italic"
                title={segment.translation_error || `Translation to ${tgtLang.toUpperCase()} unavailable`}
              >
                <span>Translation to {tgtLang.toUpperCase()} unavailable — original preserved</span>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ── ChatPanel ─────────────────────────────────────────────────────────────────

const PERMANENT_QUICK_ACTIONS = [
  { id: 'my_tasks', label: 'Tasks Assigned to Me' },
  { id: 'generate_mom', label: 'Generate Meeting MoM' },
  { id: 'summary', label: 'Meeting Summary', question: 'Summarize the discussion so far with speaker names and timestamps.' },
  { id: 'all_actions', label: 'All Action Items', question: 'List all action items, owners, and deadlines mentioned in this meeting.' },
  { id: 'decisions', label: 'Key Decisions', question: 'What key decisions have been finalized in this meeting?' },
  { id: 'my_pending', label: 'My Pending Tasks' },
];

function ChatPanel({
  meetingId,
  sendMessage,
  isWaiting,
  onJumpToSegment,
}: {
  meetingId: string;
  sendMessage: (data: object) => void;
  isWaiting: boolean;
  onJumpToSegment: (segmentId: string) => void;
}) {
  const {
    chatMessages,
    addChatMessage,
    clearChatMessages,
    dynamicSuggestions,
    suggestionsFresh,
    setDynamicSuggestions,
    clearSuggestionsFresh,
    segments,
  } = useMeetingStore();
  const [input, setInput] = useState('');
  const [chatMode, setChatMode] = useState<'meeting' | 'general'>('meeting');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [refreshingSug, setRefreshingSug] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  useEffect(() => {
    if (!suggestionsFresh) return;
    const t = setTimeout(() => clearSuggestionsFresh(), 4000);
    return () => clearTimeout(t);
  }, [suggestionsFresh, clearSuggestionsFresh]);

  function submitQuestion(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    addChatMessage(userMsg);
    sendMessage({ type: 'chat_question', question: trimmed, mode: chatMode });
  }

  async function handleQuickAction(action: (typeof PERMANENT_QUICK_ACTIONS)[number]) {
    if (action.question) {
      submitQuestion(action.question);
      return;
    }

    setActionLoading(action.id);
    addChatMessage({
      id: `user-${Date.now()}`,
      role: 'user',
      content: action.label,
      timestamp: new Date().toISOString(),
    });

    try {
      if (action.id === 'my_tasks' || action.id === 'my_pending') {
        const { data } = await meetingsApi.getMyTasks(meetingId);
        let tasks = data?.tasks || [];
        if (action.id === 'my_pending') {
          tasks = tasks.filter((t: any) => (t.status || 'open') !== 'done');
        }
        addChatMessage({
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: tasks.length
            ? `Found ${tasks.length} task(s) assigned to ${data.user_name}:`
            : `No tasks are currently assigned to ${data?.user_name || 'you'} in this meeting.`,
          timestamp: new Date().toISOString(),
          has_context: true,
          error: data?.error || null,
          structured: tasks.length ? { kind: 'tasks', title: action.label, tasks } : undefined,
        });
      } else if (action.id === 'generate_mom') {
        const { data } = await meetingsApi.generateMoM(meetingId);
        addChatMessage({
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: data?.summary || 'Meeting Minutes generated.',
          timestamp: new Date().toISOString(),
          has_context: true,
          structured: {
            kind: 'mom',
            title: 'Minutes of Meeting (MoM)',
            mom: {
              summary: data.summary,
              topics: data.topics || [],
              decisions: data.decisions || [],
              action_items: data.action_items || [],
            },
          },
        });
      }
    } catch (err: any) {
      addChatMessage({
        id: `assistant-err-${Date.now()}`,
        role: 'assistant',
        content: err?.response?.data?.detail || `Failed to run ${action.label}.`,
        timestamp: new Date().toISOString(),
        has_context: false,
        error: err?.response?.data?.detail || 'Action failed',
      });
    } finally {
      setActionLoading(null);
    }
  }

  async function handleRefreshSuggestions() {
    setRefreshingSug(true);
    try {
      const { data } = await meetingsApi.getSuggestions(meetingId, true);
      if (Array.isArray(data?.suggestions)) {
        setDynamicSuggestions(data.suggestions, data.updated_at || null, true);
      }
    } catch {}
    setRefreshingSug(false);
  }

  function handleSend() {
    if (!input.trim()) return;
    submitQuestion(input);
    setInput('');
  }

  async function handleClearChat() {
    try {
      await meetingsApi.clearChatHistory(meetingId);
      clearChatMessages();
    } catch {}
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-amber-500/15 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-amber-400" />
            <div>
              <span className="font-semibold text-sm text-white block leading-tight">NEXMEET AI Copilot</span>
              <span className="text-[10px] text-slate-400">
                {segments.length > 0 ? `${segments.length} transcript segments in context` : 'Waiting for transcript'}
              </span>
            </div>
          </div>
          {chatMessages.length > 0 && (
            <button
              onClick={handleClearChat}
              className="text-[11px] text-slate-400 hover:text-amber-400 transition-colors"
              title="Clear chat history"
            >
              Clear
            </button>
          )}
        </div>
        <div className="inline-flex w-full p-0.5 rounded-lg bg-[#14110B] border border-amber-500/20 text-[10px]">
          <button
            onClick={() => setChatMode('meeting')}
            className={`flex-1 py-1 rounded-md font-semibold transition-colors ${
              chatMode === 'meeting' ? 'bg-amber-500 text-black' : 'text-slate-400 hover:text-white'
            }`}
          >
            Meeting Only
          </button>
          <button
            onClick={() => setChatMode('general')}
            className={`flex-1 py-1 rounded-md font-semibold transition-colors ${
              chatMode === 'general' ? 'bg-amber-500 text-black' : 'text-slate-400 hover:text-white'
            }`}
          >
            General AI
          </button>
        </div>
      </div>

      {/* Permanent Quick Actions */}
      <div className="px-3 py-2 border-b border-amber-500/10 bg-[#0D0B08]/60">
        <div className="text-[10px] uppercase tracking-wider text-amber-400/80 font-semibold mb-1.5">Quick Actions</div>
        <div className="flex flex-wrap gap-1.5">
          {PERMANENT_QUICK_ACTIONS.map((action) => (
            <button
              key={action.id}
              onClick={() => handleQuickAction(action)}
              disabled={Boolean(actionLoading)}
              className="text-[10px] px-2 py-1 rounded-md bg-[#1C1810] hover:bg-amber-500/15 border border-amber-500/20 text-amber-200/90 hover:text-amber-300 transition-colors disabled:opacity-50"
            >
              {actionLoading === action.id ? 'Loading…' : action.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dynamic Suggested Questions */}
      {dynamicSuggestions.length > 0 && (
        <div className="px-3 py-2 border-b border-amber-500/10 bg-[#120F0A]/70 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Zap className="w-3 h-3 text-amber-400" />
              <span className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
                Suggested for Now
              </span>
              {suggestionsFresh && (
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  Suggestions updated
                </span>
              )}
            </div>
            <button
              onClick={handleRefreshSuggestions}
              disabled={refreshingSug}
              className="text-[10px] text-slate-400 hover:text-amber-300 transition-colors"
              title="Refresh dynamic suggestions"
            >
              {refreshingSug ? '…' : 'Refresh'}
            </button>
          </div>
          <AnimatePresence mode="popLayout">
            <div className="space-y-1">
              {dynamicSuggestions.slice(0, 4).map((q) => (
                <motion.button
                  key={q}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  onClick={() => submitQuestion(q)}
                  className="w-full text-left text-[11px] text-amber-100/90 hover:text-amber-300 bg-[#1C1810]/80 hover:bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5 transition-colors"
                >
                  {q}
                </motion.button>
              ))}
            </div>
          </AnimatePresence>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {chatMessages.length === 0 && (
          <div className="text-center py-6 text-slate-500 text-sm">
            <Bot className="w-9 h-9 mx-auto mb-2 text-amber-500/50" />
            <p className="text-slate-300 text-xs font-medium">Ask anything grounded in this meeting</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Use Quick Actions above or ask a follow-up question below.
            </p>
          </div>
        )}
        {chatMessages.map((msg, idx) => (
          <motion.div
            key={msg.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'assistant' && (
              <div className="mr-2 mt-1">
                <div className="w-6 h-6 rounded-full bg-amber-500 text-black/30 border border-amber-500/30 flex items-center justify-center">
                  <Bot className="w-3.5 h-3.5 text-amber-400" />
                </div>
              </div>
            )}
            <div className={`max-w-[85%] ${msg.role === 'user' ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
              <div className={`px-3 py-2 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-amber-500 text-black font-medium rounded-br-sm'
                  : msg.error
                    ? 'bg-red-500/10 text-red-200 rounded-bl-sm border border-red-500/30'
                    : 'bg-[#1C1810] text-slate-200 rounded-bl-sm border border-amber-500/20'
              }`}>
                {msg.content}
              </div>
              {(msg.structured as any)?.kind === 'task_flowchart' && (
                <TaskFlowchart
                  initialSummary={(msg.structured as any).summary}
                  initialTasks={(msg.structured as any).tasks || []}
                  initialFilter={(msg.structured as any).filter}
                />
              )}
              {msg.structured?.kind === 'tasks' && msg.structured.tasks && (
                <div className="w-full space-y-1.5 mt-1">
                  {msg.structured.tasks.map((t, tIdx) => (
                    <div key={tIdx} className="p-2 rounded-lg bg-[#14110B] border border-amber-500/25 text-xs">
                      <div className="font-semibold text-amber-200">{t.title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Owner: {t.owner || 'Unassigned'} · Due: {t.due_date || 'Not specified'} · Status: {t.status || 'open'}
                      </div>
                      {t.evidence && <div className="text-[10px] text-slate-500 italic mt-0.5">{t.evidence}</div>}
                    </div>
                  ))}
                </div>
              )}
              {msg.structured?.kind === 'mom' && msg.structured.mom && (
                <div className="w-full space-y-2 mt-1 p-2.5 rounded-lg bg-[#14110B] border border-amber-500/25 text-xs">
                  {msg.structured.mom.decisions && msg.structured.mom.decisions.length > 0 && (
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-amber-400">Decisions</div>
                      {msg.structured.mom.decisions.map((d: any, i: number) => (
                        <div key={i} className="text-slate-300 mt-0.5">• {d.decision}</div>
                      ))}
                    </div>
                  )}
                  {msg.structured.mom.action_items && msg.structured.mom.action_items.length > 0 && (
                    <div>
                      <div className="text-[10px] font-semibold uppercase text-emerald-400">Action Items</div>
                      {msg.structured.mom.action_items.map((a: any, i: number) => (
                        <div key={i} className="text-slate-300 mt-0.5">
                          • {a.title} ({a.owner || 'Unassigned'}{a.due_date ? `, due ${a.due_date}` : ''})
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {msg.role === 'assistant' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
                    msg.error
                      ? 'text-red-400 bg-red-500/10 border-red-500/20'
                      : msg.has_context
                        ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                        : 'text-slate-500 bg-[#1C1810] border-amber-500/20'
                  }`}>
                    {msg.error ? 'AI Error' : msg.has_context ? 'Based on transcript' : 'No context available'}
                  </span>
                  {msg.error && idx > 0 && chatMessages[idx - 1]?.role === 'user' && (
                    <button
                      onClick={() => submitQuestion(chatMessages[idx - 1].content)}
                      className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
              {msg.role === 'assistant' && msg.source_segments && msg.source_segments.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {msg.source_segments.slice(0, 3).map((seg, sIdx) => (
                    <button
                      key={`${seg.id || seg.sequence_no || sIdx}`}
                      onClick={() => seg.id && onJumpToSegment(seg.id)}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-[#1C1810] border border-amber-500/20 text-amber-300/80 hover:text-amber-300 hover:border-amber-400/50 transition-colors"
                      title={seg.source_text}
                    >
                      {seg.speaker_name || 'Speaker'} @ {seg.start_time ? formatTime(seg.start_time) : `#${seg.sequence_no}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        ))}
        {/* AI thinking */}
        {isWaiting && (
          <div className="flex items-center gap-2 text-slate-400 text-sm">
            <div className="w-6 h-6 rounded-full bg-amber-500 text-black/30 border border-amber-500/30 flex items-center justify-center">
              <Bot className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="flex items-center gap-1 px-3 py-2 rounded-xl bg-[#1C1810] border border-amber-500/20">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span className="text-xs">AI is analyzing…</span>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Input */}
      <div className="px-3 pb-3 pt-2 border-t border-amber-500/15">
        <div className="flex items-center gap-2 bg-[#1C1810] rounded-xl border border-amber-500/20 focus-within:border-amber-500 transition-colors px-3 py-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about the meeting…"
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim()}
            className="text-amber-400 hover:text-amber-300 disabled:opacity-30 transition-colors p-1"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ── CatchUpOverlay ────────────────────────────────────────────────────────────

function CatchUpOverlay({ summary, onDismiss, onAskAI }: {
  summary: CatchUpSummary;
  onDismiss: () => void;
  onAskAI: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        className="w-full max-w-2xl bg-[#110F0A] border border-amber-500/20 rounded-2xl shadow-2xl max-h-[85vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="sticky top-0 bg-[#110F0A] border-b border-amber-500/15 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-400" />
              You were away for {formatMinutes(summary.missed_duration_seconds)}
            </h2>
            <p className="text-slate-400 text-sm mt-0.5">Here&apos;s what you missed while you were gone</p>
          </div>
          <button onClick={onDismiss} className="text-slate-500 hover:text-slate-300 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {/* Summary */}
          <div>
            <p className="text-slate-300 leading-relaxed text-sm">{summary.summary}</p>
          </div>

          {/* Speaker timeline */}
          {summary.speaker_timeline.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Speaker Timeline</h3>
              <div className="rounded-xl border border-amber-500/15 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#1C1810]/60">
                      <th className="text-left px-4 py-2 text-slate-400 font-medium text-xs">Speaker</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium text-xs">Time</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium text-xs">What they said</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {summary.speaker_timeline.map((entry, i) => (
                      <tr key={i} className="hover:bg-[#1C1810]/40">
                        <td className="px-4 py-2.5 text-white font-medium whitespace-nowrap">{entry.speaker}</td>
                        <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap text-xs">
                          {formatTime(entry.from_time)} – {formatTime(entry.to_time)}
                        </td>
                        <td className="px-4 py-2.5 text-slate-300 text-xs">{entry.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Decisions */}
          {summary.decisions.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Decisions Made</h3>
              <ul className="space-y-1.5">
                {summary.decisions.map((d, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    {d}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Action items */}
          {summary.action_items.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Action Items</h3>
              <ul className="space-y-1.5">
                {summary.action_items.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <Zap className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-slate-200">{item.title}</span>
                      {item.owner && <span className="text-slate-500 text-xs ml-1">— {item.owner}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-[#110F0A] border-t border-amber-500/15 px-6 py-4 flex items-center gap-3">
          <button
            onClick={onDismiss}
            className="flex-1 py-2.5 rounded-xl bg-amber-500 text-black hover:bg-amber-400 text-white font-semibold text-sm transition-colors"
          >
            Resume Live Meeting
          </button>
          <button
            onClick={onAskAI}
            className="flex-1 py-2.5 rounded-xl bg-[#1C1810] hover:bg-slate-700 border border-amber-500/20 text-slate-300 font-semibold text-sm transition-colors"
          >
            Ask AI about what I missed
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function MeetingWorkspacePage() {
  const params = useParams<{ id: string }>();
  const meetingId = params.id;
  const router = useRouter();

  const {
    meeting, segments, agentStatus, connectionState,
    lastHeartbeat, captureGap, showCatchUp, catchUpSummary,
    selectedLanguage, isAgentJoining, lifecycleState, partialTranscript,
    setMeeting, setSelectedLanguage, setShowCatchUp,
    setIsAgentJoining, setLifecycleState, setSegments, reset,
  } = useMeetingStore();

  const { sendMessage, disconnect } = useMeetingWebSocket(
    meeting?.status === 'active' ? meetingId : null
  );

  // UI state
  const [timer, setTimer] = useState('00:00');
  const [loading, setLoading] = useState(true);
  const [langOpen, setLangOpen] = useState(false);
  const [isChatWaiting, setIsChatWaiting] = useState(false);
  const [reconnectCount, setReconnectCount] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micInterim, setMicInterim] = useState('');
  const [providerNotice, setProviderNotice] = useState<string | null>(null);
  const [highlightedSegmentId, setHighlightedSegmentId] = useState<string | null>(null);
  const [retranslating, setRetranslating] = useState(false);
  const [recording, setRecording] = useState<MeetingRecording | null>(null);
  const [recordingSyncing, setRecordingSyncing] = useState(false);
  const [moderationAlert, setModerationAlert] = useState<any | null>(null);
  const [moderationReport, setModerationReport] = useState<any | null>(null);
  const [liveParticipants, setLiveParticipants] = useState<Array<{ speaker_id: string; speaker_name: string; is_present?: boolean }>>([]);
  const [humanParticipantCount, setHumanParticipantCount] = useState<number>(0);
  const [botPresent, setBotPresent] = useState<boolean>(false);
  const [providerParticipantsAvailable, setProviderParticipantsAvailable] = useState<boolean>(false);
  const recognitionRef = useRef<any>(null);

  const loadModerationReport = useCallback(async () => {
    try {
      const res = await moderationApi.getMeetingReport(meetingId);
      setModerationReport(res.data);
    } catch {
      // Only host/admin can view moderation report
    }
  }, [meetingId]);

  useEffect(() => {
    loadModerationReport();
    const onAlert = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail && detail.meeting_id === meetingId) {
        setModerationAlert(detail);
        loadModerationReport();
      }
    };
    window.addEventListener('nexmeet:moderation_alert', onAlert);
    return () => window.removeEventListener('nexmeet:moderation_alert', onAlert);
  }, [meetingId, loadModerationReport]);
  const micDesiredRef = useRef<boolean>(false);
  const micRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

  const stopLiveMic = useCallback((clearPreference = true) => {
    micDesiredRef.current = false;
    if (micRestartTimerRef.current) {
      clearTimeout(micRestartTimerRef.current);
      micRestartTimerRef.current = null;
    }
    if (clearPreference && typeof window !== 'undefined') {
      try { localStorage.removeItem(`nexmeet_live_mic_${meetingId}`); } catch {}
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try { rec.onend = null; rec.onerror = null; rec.stop(); } catch {}
    }
    setMicActive(false);
    setMicInterim('');
  }, [meetingId]);

  const startLiveMic = useCallback(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setProviderNotice('Browser SpeechRecognition requires Chrome or Edge.');
      return;
    }

    if (micRestartTimerRef.current) {
      clearTimeout(micRestartTimerRef.current);
      micRestartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.onend = null; recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }

    micDesiredRef.current = true;
    try { localStorage.setItem(`nexmeet_live_mic_${meetingId}`, '1'); } catch {}

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    const micLangCode = useMeetingStore.getState().selectedLanguage || 'en';
    const speechLocaleMap: Record<string, string> = {
      en: 'en-US', hi: 'hi-IN', gu: 'gu-IN', ta: 'ta-IN', te: 'te-IN',
      ml: 'ml-IN', kn: 'kn-IN', bn: 'bn-IN', mr: 'mr-IN', pa: 'pa-IN',
      es: 'es-ES', fr: 'fr-FR', de: 'de-DE', ar: 'ar-SA', ja: 'ja-JP',
    };
    rec.lang = speechLocaleMap[micLangCode] || 'en-US';
    rec.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          sendMessageRef.current({
            type: 'live_utterance',
            text: transcript.trim(),
            speaker_name: useAuthStore.getState().user?.name || 'You (Live Mic)',
            source_language: micLangCode,
            target_language: useMeetingStore.getState().selectedLanguage,
          });
          setMicInterim('');
        } else {
          interim += transcript;
        }
      }
      if (interim) setMicInterim(interim);
    };
    rec.onerror = (event: any) => {
      const errCode = event?.error;
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed' || errCode === 'audio-capture') {
        setProviderNotice(
          errCode === 'audio-capture'
            ? 'No microphone detected. Please connect a mic and try again.'
            : 'Microphone permission was denied. Allow mic access in browser settings.'
        );
        stopLiveMic(true);
      }
      // Transient errors ('no-speech', 'aborted', 'network') keep micActive=true; onend will auto-restart.
    };
    rec.onend = () => {
      if (!micDesiredRef.current) return;
      if (micRestartTimerRef.current) clearTimeout(micRestartTimerRef.current);
      micRestartTimerRef.current = setTimeout(() => {
        if (!micDesiredRef.current || recognitionRef.current !== rec) return;
        try {
          rec.start();
        } catch {
          // If start fails because instance is stale, recreate cleanly
          if (micDesiredRef.current) startLiveMic();
        }
      }, 150);
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setMicActive(true);
    } catch {
      setMicActive(true);
    }
  }, [meetingId, stopLiveMic]);

  useEffect(() => {
    if (meeting?.status === 'active' && typeof window !== 'undefined') {
      try {
        if (localStorage.getItem(`nexmeet_live_mic_${meetingId}`) === '1' && !micDesiredRef.current) {
          startLiveMic();
        }
      } catch {}
    }
    return () => {
      if (micRestartTimerRef.current) clearTimeout(micRestartTimerRef.current);
      if (recognitionRef.current) {
        try { recognitionRef.current.onend = null; recognitionRef.current.stop(); } catch {}
        recognitionRef.current = null;
      }
      micDesiredRef.current = false;
    };
  }, [meeting?.status, meetingId, startLiveMic]);

  const loadRecording = useCallback(async () => {
    try {
      const shouldSync = meeting?.provider !== 'mock';
      const res = await recordingsApi.getForMeeting(meetingId, shouldSync);
      setRecording(res.data);
    } catch {
      // ignore if recording not yet created
    }
  }, [meetingId, meeting?.provider]);

  useEffect(() => {
    if (!meeting || meeting.provider === 'mock') return;
    if (recording?.status === 'completed' && recording?.has_file) return;
    const id = setInterval(() => {
      recordingsApi.syncForMeeting(meetingId).then((r) => setRecording(r.data)).catch(() => {});
    }, 12000);
    return () => clearInterval(id);
  }, [meeting, meetingId, recording?.status, recording?.has_file]);

  const handleSyncRecording = async () => {
    setRecordingSyncing(true);
    try {
      const res = await recordingsApi.syncForMeeting(meetingId);
      setRecording(res.data);
    } catch {
      // ignore
    } finally {
      setRecordingSyncing(false);
    }
  };

  useEffect(() => {
    loadRecording();
  }, [loadRecording, lifecycleState, meeting?.status]);

  function jumpToSegment(segmentId: string) {
    setHighlightedSegmentId(segmentId);
    const el = document.getElementById(`segment-${segmentId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setTimeout(() => setHighlightedSegmentId((cur) => (cur === segmentId ? null : cur)), 2500);
  }

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const transcriptContainerRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const speakerColorMap = useRef<Map<string, string>>(new Map());
  const statusPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Unique speakers + live Recall.ai participants
  const speakers = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ speaker_id: string; speaker_name: string }> = [];
    for (const s of segments) {
      const key = (s.speaker_name || s.speaker_id).toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push({ speaker_id: s.speaker_id, speaker_name: s.speaker_name });
      }
    }
    for (const p of liveParticipants) {
      const key = (p.speaker_name || p.speaker_id).toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(p);
      }
    }
    return list;
  }, [segments, liveParticipants]);

  useEffect(() => {
    const onPart = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (Array.isArray(detail)) {
        setLiveParticipants(detail);
        setHumanParticipantCount(detail.length);
        setProviderParticipantsAvailable(detail.length > 0);
      } else if (detail && typeof detail === 'object') {
        setLiveParticipants(detail.participants || []);
        setHumanParticipantCount(detail.human_count ?? (detail.participants?.length || 0));
        setBotPresent(Boolean(detail.bot_present));
        setProviderParticipantsAvailable(Boolean(detail.provider_available));
      }
    };
    window.addEventListener('nexmeet:participants_updated', onPart);
    return () => window.removeEventListener('nexmeet:participants_updated', onPart);
  }, []);

  // Duration timer
  useEffect(() => {
    if (!meeting?.start_time) return;
    const id = setInterval(() => setTimer(formatDuration(meeting.start_time)), 1_000);
    return () => clearInterval(id);
  }, [meeting?.start_time]);

  // Reconnect counter
  useEffect(() => {
    if (connectionState === 'reconnecting') setReconnectCount((c) => c + 1);
  }, [connectionState]);

  // Auto-scroll
  useEffect(() => {
    if (autoScroll) transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [segments, autoScroll]);

  // Scroll events
  function handleTranscriptScroll() {
    const el = transcriptContainerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    setAutoScroll(nearBottom);
    setShowScrollBtn(!nearBottom);
  }

  // Chat waiting flag: set on user send, clear on AI reply
  useEffect(() => {
    const last = [...useMeetingStore.getState().chatMessages].reverse().find((m) => m.role === 'user');
    if (!last) return;
    setIsChatWaiting(true);
  }, []);

  useEffect(() => {
    const msgs = useMeetingStore.getState().chatMessages;
    const lastRole = msgs[msgs.length - 1]?.role;
    if (lastRole === 'assistant') setIsChatWaiting(false);
  });

  // On mount: fetch meeting, join agent, start poll
  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        const { data } = await meetingsApi.get(meetingId);
        if (!mounted) return;
        setMeeting(data);
        if (data.lifecycle_state) setLifecycleState(data.lifecycle_state);
        if (data.failure_reason) setProviderNotice(data.failure_reason);

        // Load persisted transcript segments (supports browser refresh & completed meetings)
        try {
          const tRes = await meetingsApi.transcript(meetingId);
          if (mounted && Array.isArray(tRes.data) && tRes.data.length > 0) {
            setSegments(tRes.data);
            meetingsApi.getSuggestions(meetingId)
              .then(({ data: sData }) => {
                if (mounted && Array.isArray(sData?.suggestions)) {
                  useMeetingStore.getState().setDynamicSuggestions(sData.suggestions, sData.updated_at || null, false);
                }
              })
              .catch(() => {});
          }
        } catch {}

        // Load persisted participant language & audio preferences
        try {
          const pRes = await meetingsApi.getPreferences(meetingId);
          if (mounted && pRes.data) {
            useMeetingStore.getState().setParticipantPref(pRes.data);
          }
        } catch {}

        // Load persisted AI chat history for this user & meeting
        try {
          const cRes = await meetingsApi.getChatHistory(meetingId);
          if (mounted && Array.isArray(cRes.data)) {
            useMeetingStore.getState().setChatMessages(
              cRes.data.map((m: any) => ({
                id: m.id,
                role: m.role,
                content: m.content,
                timestamp: m.created_at,
                source_segments: m.source_segments || [],
                has_context: m.has_context,
                error: m.error_message || null,
              }))
            );
          }
        } catch {}

        if (data.status === 'pending' || data.status === 'active') {
          setIsAgentJoining(true);
          try {
            const joinRes = await meetingsApi.joinAgent(meetingId);
            if (joinRes.data?.lifecycle_state) setLifecycleState(joinRes.data.lifecycle_state);
            if (joinRes.data?.status === 'unconfigured' || joinRes.data?.status === 'failed') {
              const errCode = joinRes.data?.error_code ? `[${joinRes.data.error_code}] ` : '';
              setProviderNotice(`${errCode}${joinRes.data?.message || 'Provider join failed.'}`);
            } else {
              setMeeting({ ...data, status: 'active', lifecycle_state: joinRes.data?.lifecycle_state || 'JOIN_REQUESTED' });
            }
          } catch {}
          setIsAgentJoining(false);
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    init();

    // Status poll every 10s
    statusPollRef.current = setInterval(async () => {
      try {
        const { data } = await meetingsApi.status(meetingId);
        if (data?.agent_status) useMeetingStore.getState().setAgentStatus(data.agent_status);
        if (data?.heartbeat_at) useMeetingStore.getState().setLastHeartbeat(data.heartbeat_at);
        if (data?.lifecycle_state) useMeetingStore.getState().setLifecycleState(data.lifecycle_state);
        if (data?.failure_reason) setProviderNotice(data.failure_reason);
      } catch {}
    }, 10_000);

    return () => {
      mounted = false;
      if (statusPollRef.current) clearInterval(statusPollRef.current);
      disconnect();
      reset();
    };
  }, [meetingId]);

  async function handleEndMeeting() {
    if (!confirm('Stop meeting and finalize transcript?')) return;
    stopLiveMic(true);
    try {
      await meetingsApi.end(meetingId);
      disconnect();
      router.push(`/meetings/${meetingId}/transcript`);
    } catch (e: any) {
      const msg = e?.response?.data?.detail || e?.message || 'Unable to reach backend to finalize meeting.';
      setProviderNotice(`Could not end meeting cleanly: ${msg}`);
    }
  }

  function focusChatInput() {
    setShowCatchUp(false);
    setTimeout(() => chatInputRef.current?.focus(), 300);
  }

  const provider = meeting?.provider ?? 'mock';
  const providerInfo = PROVIDER_DISPLAY[provider] ?? PROVIDER_DISPLAY.mock;
  const selectedLang = SUPPORTED_LANGUAGES.find((l) => l.code === selectedLanguage);

  if (loading) {
    return (
      <div className="min-h-screen bg-navy-900 flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 className="w-10 h-10 text-amber-400 animate-spin mx-auto" />
          <p className="text-slate-400 text-sm">Loading meeting…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-[#0B0F1A] flex flex-col overflow-hidden">
      {/* ── TOP BAR ── */}
      <header className="shrink-0 h-14 border-b border-amber-500/15 bg-[#110F0A]/80 backdrop-blur flex items-center px-4 gap-4 z-10">
        {/* Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div
            className="shrink-0 px-2 py-0.5 rounded-md text-xs font-semibold"
            style={{ backgroundColor: providerInfo.color + '22', color: providerInfo.color }}
          >
            {providerInfo.icon} {providerInfo.name}
          </div>
          <h1 className="text-white font-semibold truncate text-sm">
            {meeting?.title || 'Untitled Meeting'}
          </h1>
        </div>

        {/* Duration */}
        <div className="flex items-center gap-1.5 text-slate-400 text-sm shrink-0">
          <Clock className="w-4 h-4" />
          <span className="font-mono">{timer}</span>
        </div>

        {/* Connection */}
        <div className={`flex items-center gap-1.5 text-xs shrink-0 ${
          connectionState === 'connected' ? 'text-emerald-400' :
          connectionState === 'reconnecting' ? 'text-yellow-400' : 'text-red-400'
        }`}>
          {connectionState === 'connected' ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
          <span className="hidden sm:inline capitalize">{connectionState}</span>
        </div>

        {/* End */}
        <button
          onClick={handleEndMeeting}
          className="shrink-0 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 text-xs font-semibold transition-colors"
        >
          End Meeting
        </button>
      </header>

      {/* ── RECONNECT BANNER ── */}
      <AnimatePresence>
        {connectionState === 'reconnecting' && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="shrink-0 overflow-hidden"
          >
            <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-2.5 flex items-center gap-2 text-sm text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Your connection was interrupted. <strong>NAXMEET cloud agent is still active and recording.</strong></span>
              <span className="ml-auto text-xs text-amber-400/70">Reconnect attempt #{reconnectCount}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── SUBTLE REAL-TIME MODERATION WARNING (HOST/ADMIN ONLY) ── */}
      {moderationAlert && (
        <div className="shrink-0 bg-amber-500/10 border-b border-amber-500/30 px-4 py-2 flex items-center gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Moderation Notice ({moderationAlert.severity?.toUpperCase()}): Potential{' '}
            <strong className="text-amber-300">{String(moderationAlert.category || '').replace(/_/g, ' ')}</strong>{' '}
            detected from <strong>{moderationAlert.speaker_name || 'Speaker'}</strong>.
          </span>
          <button
            onClick={() => setModerationAlert(null)}
            className="ml-auto p-1 rounded hover:bg-white/10 text-amber-300"
            title="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ── MAIN 3-PANEL LAYOUT ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── LEFT PANEL ── */}
        <div className="w-72 shrink-0 border-r border-amber-500/15 bg-[#110F0A]/50 flex flex-col overflow-y-auto">
          <div className="p-4 space-y-4">
            {/* Agent status */}
            <AgentStatusBar
              agentStatus={agentStatus}
              lastHeartbeat={lastHeartbeat}
              captureGap={captureGap}
            />

            {/* Exact Lifecycle State & Audio Capture indicator */}
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#1C1810] border border-amber-500/20 text-xs">
              <span className="text-slate-400">State</span>
              <span className={`font-mono font-semibold ${
                lifecycleState === 'FAILED' ? 'text-red-400' :
                lifecycleState === 'CAPTURING_AUDIO' || lifecycleState === 'TRANSCRIBING' ? 'text-emerald-400' :
                lifecycleState === 'WAITING_FOR_ADMISSION' ? 'text-amber-400' :
                'text-amber-300'
              }`}>
                {lifecycleState}
              </span>
            </div>

            {(lifecycleState === 'CAPTURING_AUDIO' || lifecycleState === 'TRANSCRIBING') && (
              <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 font-medium flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Listening / Capturing Audio
              </div>
            )}

            {isAgentJoining && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-3 h-3 animate-spin" />
                AI agent is joining the meeting…
              </div>
            )}

            {/* Meeting Video Recording Status */}
            <div className="p-3 rounded-xl bg-[#1C1810]/80 border border-amber-500/20 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                  <Video className="w-3.5 h-3.5 text-amber-400" />
                  Meeting Recording
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase tracking-wide ${
                  recording?.status === 'recording'
                    ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                    : recording?.status === 'completed'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : recording?.status === 'failed' || recording?.status === 'interrupted'
                    ? 'bg-red-500/15 text-red-300 border border-red-500/20'
                    : recording?.status === 'processing' || recording?.status === 'starting'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}>
                  {recording?.status === 'recording' && (
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse mr-1" />
                  )}
                  {(recording?.status || 'not_started').replace(/_/g, ' ')}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 space-y-0.5">
                <div>Format: <span className="text-slate-200">{recording?.format?.toUpperCase() || 'MP4'} · {recording?.quality || '720p'}</span></div>
                {recording?.duration_seconds ? (
                  <div>Duration: <span className="text-slate-200 font-mono">{Math.floor(recording.duration_seconds / 60)}m {Math.round(recording.duration_seconds % 60)}s</span></div>
                ) : null}
                {recording?.error_message && (
                  <div className="text-[10px] text-amber-300/90 leading-snug">{recording.error_message}</div>
                )}
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                {recording?.status === 'completed' && recording.has_file && (
                  <Link
                    href={`/recordings/${recording.id}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-semibold transition-colors"
                  >
                    <Play className="w-3 h-3" />
                    Watch Recording
                  </Link>
                )}
                <button
                  onClick={handleSyncRecording}
                  disabled={recordingSyncing}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14110B] hover:bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[11px] font-medium transition-colors disabled:opacity-50"
                  title="Sync recording status & file from Recall.ai"
                >
                  <RefreshCw className={`w-3 h-3 ${recordingSyncing ? 'animate-spin' : ''}`} />
                  Sync
                </button>
              </div>
            </div>

            {/* NEXMEET Universal Language Bridge */}
            <LanguageBridgePanel meetingId={meetingId} sendMessage={sendMessage} />

            {/* Foul Language Report Summary (Host / Admin only) */}
            {moderationReport && (
              <div className="p-3 rounded-xl bg-[#1C1810]/80 border border-amber-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-200">Foul Language Report</span>
                  <button
                    onClick={loadModerationReport}
                    className="text-[10px] text-amber-400 hover:text-amber-300"
                  >
                    Refresh
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-[#14110B] border border-white/5">
                    <div className="text-slate-400">Detected</div>
                    <div className="text-sm font-bold text-amber-300">{moderationReport.total_detected_incidents}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#14110B] border border-white/5">
                    <div className="text-slate-400">Confirmed</div>
                    <div className="text-sm font-bold text-red-400">{moderationReport.confirmed_violations}</div>
                  </div>
                </div>
                {moderationReport.total_detected_incidents > 0 && (
                  <div className="text-[10px] text-slate-400 space-y-0.5">
                    <div>
                      Severity: H:{moderationReport.severity_distribution?.high || 0} · M:{moderationReport.severity_distribution?.medium || 0} · L:{moderationReport.severity_distribution?.low || 0}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Live Mic Audio Bridge */}
            <div className="p-3 rounded-xl bg-[#1C1810]/60 border border-amber-500/20/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Local Mic Bridge</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${micActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-400'}`}>
                  {micActive ? 'Listening' : 'Off'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                Speak into your mic during a live Google Meet / Zoom call to transcribe &amp; translate in real time.
              </p>
              <button
                onClick={() => {
                  if (micActive) {
                    stopLiveMic(true);
                  } else {
                    startLiveMic();
                  }
                }}
                className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  micActive
                    ? 'bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300'
                    : 'bg-amber-500 text-black hover:bg-amber-400 text-white'
                }`}
              >
                {micActive ? <><MicOff className="w-3.5 h-3.5" /> Stop Live Mic</> : <><Mic className="w-3.5 h-3.5" /> Start Live Mic</>}
              </button>
              {micInterim && (
                <p className="text-[11px] text-amber-300 italic truncate">&ldquo;{micInterim}&rdquo;</p>
              )}
            </div>

            {providerNotice && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed break-words overflow-hidden">
                <strong>Cloud Bot Notice:</strong> {providerNotice}
              </div>
            )}

            {/* Speakers */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs text-slate-500 uppercase tracking-wider font-medium">
                  <Users className="inline w-3 h-3 mr-1" />
                  {providerParticipantsAvailable
                    ? `${humanParticipantCount} Participant${humanParticipantCount === 1 ? '' : 's'}`
                    : `Participants (${speakers.length})`}
                </label>
                {botPresent && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-medium">
                    Bot Present
                  </span>
                )}
              </div>
              {speakers.length === 0 ? (
                <p className="text-xs text-slate-600 italic">No speakers detected yet</p>
              ) : (
                <div className="space-y-1.5">
                  {speakers.map((seg) => {
                    const color = getSpeakerColor(seg.speaker_name, speakerColorMap);
                    return (
                      <div key={seg.speaker_id} className="flex items-center gap-2">
                        <SpeakerAvatar name={seg.speaker_name} color={color} size="sm" />
                        <span className="text-sm text-slate-300 truncate">{seg.speaker_name}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Continuity notice */}
            <div className="rounded-lg bg-[#1C1810]/60 border border-amber-500/20 p-3 text-xs text-slate-400 flex items-start gap-2">
              <Bot className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>Cloud agent continues recording even if you lose connection.</span>
            </div>
          </div>
        </div>

        {/* ── CENTER PANEL: Transcript ── */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="shrink-0 px-4 py-2 border-b border-amber-500/15 flex items-center gap-2 bg-[#110F0A]/30">
            <FileText className="w-4 h-4 text-slate-500" />
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Live Transcript</span>
            <span className="ml-auto text-xs text-slate-600">{segments.length} segments</span>
          </div>

          <div
            ref={transcriptContainerRef}
            onScroll={handleTranscriptScroll}
            className="flex-1 overflow-y-auto py-2"
          >
            {segments.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center px-6 text-slate-600">
                <FileText className="w-12 h-12 mb-3 text-slate-800" />
                <p className="text-slate-400 text-sm font-medium">Waiting for transcript…</p>
                <p className="text-xs mt-1">The AI agent is joining the meeting.</p>
              </div>
            ) : (
              <div>
                {segments.map((seg) => (
                  <TranscriptSegmentCard
                    key={seg.id}
                    meetingId={meetingId}
                    segment={seg}
                    color={getSpeakerColor(seg.speaker_name, speakerColorMap)}
                    selectedLanguage={selectedLanguage}
                    highlighted={highlightedSegmentId === seg.id}
                  />
                ))}
                {partialTranscript && (
                  <div className="px-4 py-2 text-xs text-amber-300/80 italic">
                    <span className="font-semibold not-italic">{partialTranscript.speaker_name}:</span> {partialTranscript.source_text}…
                  </div>
                )}
                <div ref={transcriptEndRef} />
              </div>
            )}
          </div>

          {/* Scroll-to-bottom button */}
          <AnimatePresence>
            {showScrollBtn && (
              <motion.button
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                onClick={() => { setAutoScroll(true); transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }}
                className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500 text-black text-white text-xs font-medium shadow-lg hover:bg-amber-400 transition-colors z-20"
              >
                <ArrowDown className="w-3 h-3" />
                Jump to live
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* ── RIGHT PANEL: Chat ── */}
        <div className="w-80 shrink-0 border-l border-amber-500/15 bg-[#110F0A]/50 flex flex-col overflow-hidden">
          <ChatPanel
            meetingId={meetingId}
            sendMessage={sendMessage}
            isWaiting={isChatWaiting}
            onJumpToSegment={jumpToSegment}
          />
        </div>
      </div>

      {/* ── CATCH-UP OVERLAY ── */}
      <AnimatePresence>
        {showCatchUp && catchUpSummary && (
          <CatchUpOverlay
            summary={catchUpSummary}
            onDismiss={() => setShowCatchUp(false)}
            onAskAI={focusChatInput}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
