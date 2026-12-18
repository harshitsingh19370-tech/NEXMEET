'use client';
import { useMeetingStore } from '@/store/meetingStore';
import { cn, Avatar, Badge, ConnectionStatusDot } from '@/components/ui';
import { Bot, Wifi, WifiOff, AlertTriangle, Loader2, Shield } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { SUPPORTED_LANGUAGES } from '@/types';

export function AgentStatusBar() {
  const { agentStatus, lastHeartbeat, captureGap, connectionState } = useMeetingStore();

  const parseUtc = (iso: string) =>
    new Date(iso.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(iso) ? iso : iso + 'Z').getTime();

  const isHeartbeatRecent = lastHeartbeat
    ? (Date.now() - parseUtc(lastHeartbeat)) < 30000
    : false;

  const isConfirmedActive = agentStatus === 'connected' && isHeartbeatRecent;

  const statusConfig: Record<string, { icon: React.ReactNode; text: string; color: string; bg: string }> = {
    connected: {
      icon: <Bot className="w-4 h-4" />,
      text: 'AI Agent Active',
      color: 'text-success',
      bg: 'bg-success/10 border-success/30',
    },
    connecting: {
      icon: <Loader2 className="w-4 h-4 animate-spin" />,
      text: 'Connecting...',
      color: 'text-warning',
      bg: 'bg-warning/10 border-warning/30',
    },
    reconnecting: {
      icon: <Loader2 className="w-4 h-4 animate-spin" />,
      text: 'Agent Reconnecting',
      color: 'text-warning',
      bg: 'bg-warning/10 border-warning/30',
    },
    gap: {
      icon: <AlertTriangle className="w-4 h-4" />,
      text: 'Capture Gap',
      color: 'text-warning',
      bg: 'bg-warning/10 border-warning/30',
    },
    disconnected: {
      icon: <WifiOff className="w-4 h-4" />,
      text: 'Agent Disconnected',
      color: 'text-danger',
      bg: 'bg-danger/10 border-danger/30',
    },
    ended: {
      icon: <WifiOff className="w-4 h-4" />,
      text: 'Session Ended',
      color: 'text-slate-400',
      bg: 'bg-white/5 border-white/10',
    },
    initializing: {
      icon: <Loader2 className="w-4 h-4 animate-spin" />,
      text: 'Initializing...',
      color: 'text-slate-400',
      bg: 'bg-white/5 border-white/10',
    },
  };

  const cfg = statusConfig[agentStatus] || statusConfig.initializing;

  return (
    <div className={cn('flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-sm font-medium', cfg.bg, cfg.color)}>
      {isConfirmedActive ? (
        <span className="relative flex">
          <span className="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-success opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
        </span>
      ) : (
        cfg.icon
      )}
      <span>{isConfirmedActive ? 'AI Agent Active' : cfg.text}</span>
      {captureGap && (
        <Badge variant="warning" className="ml-auto text-xs">Gap</Badge>
      )}
    </div>
  );
}

// ---- Language Selector ----
export function LanguageSelector() {
  const { selectedLanguage, setSelectedLanguage } = useMeetingStore();

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium text-slate-400 uppercase tracking-wide">Caption Language</label>
      <select
        value={selectedLanguage}
        onChange={(e) => setSelectedLanguage(e.target.value)}
        className="w-full bg-surface-light border border-white/10 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-primary-500 cursor-pointer"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.flag} {lang.name}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---- Speaker List ----
export function SpeakerList() {
  const { segments } = useMeetingStore();

  const speakers = Array.from(
    new Map(segments.map((s) => [s.speaker_id, { id: s.speaker_id, name: s.speaker_name }])).values()
  );

  if (speakers.length === 0) {
    return (
      <div className="text-xs text-slate-500 text-center py-4">
        No speakers detected yet
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {speakers.map((speaker) => (
        <div key={speaker.id} className="flex items-center gap-2.5 py-1">
          <Avatar name={speaker.name} size="sm" />
          <span className="text-sm text-slate-300 truncate">{speaker.name}</span>
        </div>
      ))}
    </div>
  );
}
