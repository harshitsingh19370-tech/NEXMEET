'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Link2,
  Video,
  Info,
  CheckCircle2,
  XCircle,
  ChevronDown,
  Loader2,
  Bot,
  Globe,
  AlertTriangle,
} from 'lucide-react';
import { meetingsApi, workspacesApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { useWorkspace } from '@/hooks/useWorkspace';
import { SUPPORTED_LANGUAGES } from '@/types';

// ── Provider detection ────────────────────────────────────────────────────────

type Provider = 'zoom' | 'google_meet' | 'teams' | 'mock' | null;

interface ProviderInfo {
  name: string;
  color: string;
  icon: React.ReactNode;
  supported: boolean;
  hint?: string;
}

function detectProvider(url: string): { provider: Provider; info: ProviderInfo | null } {
  if (!url.trim()) return { provider: null, info: null };
  if (/zoom\.us/i.test(url)) return {
    provider: 'zoom',
    info: { name: 'Zoom', color: '#2D8CFF', icon: <Video className="w-5 h-5" />, supported: true },
  };
  if (/meet\.google\.com/i.test(url)) return {
    provider: 'google_meet',
    info: { name: 'Google Meet', color: '#00897B', icon: <Video className="w-5 h-5" />, supported: true },
  };
  if (/teams\.microsoft\.com/i.test(url)) return {
    provider: 'teams',
    info: { name: 'Microsoft Teams', color: '#5059C9', icon: <Video className="w-5 h-5" />, supported: true },
  };
  if (/mock:\/\//i.test(url)) return {
    provider: 'mock',
    info: { name: 'Demo Mode', color: '#D4AF37', icon: <Bot className="w-5 h-5" />, supported: true },
  };
  return {
    provider: null,
    info: { name: 'Unknown Provider', color: '#6B7280', icon: <Link2 className="w-5 h-5" />, supported: false, hint: 'Supported: Zoom, Google Meet, Microsoft Teams, or mock://demo.naxmeet.ai' },
  };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function NewMeetingPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { workspaces, activeWorkspace } = useWorkspace();

  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState(user?.preferred_language ?? 'en');
  const [meetingScope, setMeetingScope] = useState<'personal' | 'workspace'>(activeWorkspace ? 'workspace' : 'personal');
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>(activeWorkspace?.id || '');
  const [visibility, setVisibility] = useState<'workspace' | 'restricted' | 'private'>('workspace');
  const [wsMembers, setWsMembers] = useState<any[]>([]);
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const [consentChecked, setConsentChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [langOpen, setLangOpen] = useState(false);

  useEffect(() => {
    if (activeWorkspace?.id && !selectedWorkspaceId) {
      setSelectedWorkspaceId(activeWorkspace.id);
      setMeetingScope('workspace');
    }
  }, [activeWorkspace?.id, selectedWorkspaceId]);

  useEffect(() => {
    if (meetingScope === 'workspace' && selectedWorkspaceId) {
      workspacesApi
        .members(selectedWorkspaceId)
        .then(({ data }) => setWsMembers(Array.isArray(data) ? data : []))
        .catch(() => setWsMembers([]));
    } else {
      setWsMembers([]);
      setSelectedParticipants([]);
    }
  }, [meetingScope, selectedWorkspaceId]);

  const toggleParticipant = (uid: string) => {
    setSelectedParticipants((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const { provider, info } = detectProvider(url);

  const selectedLang = SUPPORTED_LANGUAGES.find((l) => l.code === language) ?? SUPPORTED_LANGUAGES[0];

  const canSubmit = url.trim() !== '' && consentChecked && (info?.supported ?? false) && !loading;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setLoading(true);
    try {
      const { data: meeting } = await meetingsApi.create({
        meeting_url: url.trim(),
        title: title.trim() || undefined,
        target_language: language,
        meeting_type: meetingScope,
        workspace_id: meetingScope === 'workspace' && selectedWorkspaceId ? selectedWorkspaceId : null,
        visibility: meetingScope === 'workspace' ? visibility : 'private',
        participant_user_ids: meetingScope === 'workspace' && selectedParticipants.length > 0 ? selectedParticipants : undefined,
      });
      await meetingsApi.grantConsent(meeting.id);
      router.push(`/meetings/${meeting.id}`);
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? 'Failed to create meeting. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-navy-900 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-xl"
      >
        {/* Header */}
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-500 text-black/20 border border-amber-500/30 mb-4">
            <Bot className="w-7 h-7 text-amber-400" />
          </div>
          <h1 className="text-2xl font-bold text-white">Start a New Meeting</h1>
          <p className="text-slate-400 mt-1 text-sm">Join with your AI assistant. It will transcribe, summarise, and answer questions in real-time.</p>
        </div>

        {/* Demo mode info */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.1 }}
          className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex gap-3"
        >
          <Info className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-amber-300 text-sm font-medium">Demo Mode Available</p>
            <p className="text-amber-200/70 text-xs mt-0.5">
              Using <code className="bg-indigo-900/60 px-1 rounded text-amber-300">mock://demo.naxmeet.ai</code> as the meeting URL will create a fully functional demo meeting without needing a real provider. Perfect for testing.
            </p>
          </div>
        </motion.div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* URL Field */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-300">
              Meeting URL <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-slate-500">
                {info ? (
                  <span style={{ color: info.color }}>{info.icon}</span>
                ) : (
                  <Link2 className="w-5 h-5" />
                )}
              </div>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://zoom.us/j/... or mock://demo.naxmeet.ai"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#1C1810]/60 border border-amber-500/20 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
                required
              />
            </div>

            {/* Provider badge */}
            <AnimatePresence mode="wait">
              {url.trim() && info && (
                <motion.div
                  key={info.name}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className={`flex items-center gap-2 mt-1.5 text-xs px-3 py-1.5 rounded-lg w-fit ${info.supported ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
                    {info.supported ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                    <span>{info.supported ? `${info.name} detected — supported` : info.hint ?? info.name}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Title Field */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-300">
              Meeting Title <span className="text-slate-500 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Q4 Planning Sync"
              className="w-full px-4 py-3 rounded-xl bg-[#1C1810]/60 border border-amber-500/20 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
            />
          </div>

          {/* Meeting Scope: Personal vs Workspace */}
          {workspaces.length > 0 && (
            <div className="space-y-3 p-4 rounded-xl bg-black/30 border border-white/10">
              <label className="block text-xs font-semibold uppercase tracking-wider text-amber-300">
                Meeting Context
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMeetingScope('personal')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    meetingScope === 'personal'
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                      : 'bg-black/40 border-white/10 text-slate-400'
                  }`}
                >
                  Personal Meeting
                </button>
                <button
                  type="button"
                  onClick={() => setMeetingScope('workspace')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    meetingScope === 'workspace'
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                      : 'bg-black/40 border-white/10 text-slate-400'
                  }`}
                >
                  Workspace Team Meeting
                </button>
              </div>

              {meetingScope === 'workspace' && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={selectedWorkspaceId}
                      onChange={(e) => setSelectedWorkspaceId(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#1C1810] border border-amber-500/20 text-xs text-white"
                    >
                      <option value="">Select Workspace...</option>
                      {workspaces.map((ws) => (
                        <option key={ws.id} value={ws.id}>
                          {ws.name} ({ws.my_role})
                        </option>
                      ))}
                    </select>
                    <select
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as any)}
                      className="px-3 py-2 rounded-xl bg-[#1C1810] border border-amber-500/20 text-xs text-white"
                    >
                      <option value="workspace">Visible to All Workspace Members</option>
                      <option value="restricted">Restricted (Selected Members Only)</option>
                      <option value="private">Private (Host & Admins Only)</option>
                    </select>
                  </div>

                  {wsMembers.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-slate-400">Select Team Participants ({selectedParticipants.length} selected):</p>
                      <div className="max-h-28 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {wsMembers.map((m) => (
                          <label
                            key={m.user_id}
                            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/5 text-xs text-slate-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={selectedParticipants.includes(m.user_id)}
                              onChange={() => toggleParticipant(m.user_id)}
                              className="accent-amber-500"
                            />
                            <span className="truncate">{m.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Language Preference */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-300">
              <Globe className="inline w-4 h-4 mr-1.5 text-slate-400" />
              Primary Transcription Language
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setLangOpen(!langOpen)}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-[#1C1810]/60 border border-amber-500/20 text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <span className="text-lg">{selectedLang.flag}</span>
                  <span>{selectedLang.name}</span>
                </span>
                <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${langOpen ? 'rotate-180' : ''}`} />
              </button>
              <AnimatePresence>
                {langOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="absolute z-50 w-full mt-1 bg-[#1C1810] border border-amber-500/20 rounded-xl shadow-xl overflow-hidden"
                  >
                    <div className="max-h-52 overflow-y-auto py-1">
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => { setLanguage(lang.code); setLangOpen(false); }}
                          className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm text-left hover:bg-slate-700 transition-colors ${language === lang.code ? 'text-amber-400 bg-amber-500/10' : 'text-slate-300'}`}
                        >
                          <span className="text-base">{lang.flag}</span>
                          <span>{lang.name}</span>
                          {language === lang.code && <CheckCircle2 className="w-4 h-4 ml-auto" />}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Consent Section */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
            <div className="flex gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-amber-300 font-semibold text-sm">Recording & Transcription Consent Required</p>
                <p className="text-amber-200/80 text-xs mt-1 leading-relaxed">
                  By proceeding, you confirm that <strong className="text-amber-300">all participants will be informed</strong> that an AI agent is joining this meeting. Recording and transcription consent is required before the AI agent may join. Failure to disclose this may violate privacy laws in your jurisdiction.
                </p>
              </div>
            </div>
            <label className="flex items-start gap-3 cursor-pointer group">
              <div className="relative mt-0.5 shrink-0">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="sr-only"
                />
                <div
                  onClick={() => setConsentChecked(!consentChecked)}
                  className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${consentChecked ? 'bg-amber-500 text-black border-indigo-600' : 'border-slate-500 bg-[#1C1810] group-hover:border-slate-400'}`}
                >
                  {consentChecked && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                </div>
              </div>
              <span className="text-sm text-slate-300 leading-relaxed">
                I confirm that all participants have been informed and have <strong className="text-white">explicitly consented</strong> to AI recording and transcription of this meeting.
              </span>
            </label>
          </div>

          {/* Error */}
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm"
              >
                <XCircle className="w-4 h-4 shrink-0" />
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Submit */}
          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl font-semibold text-white bg-amber-500 text-black hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-200 shadow-lg shadow-indigo-900/40"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Creating Meeting…
              </>
            ) : (
              <>
                <Bot className="w-5 h-5" />
                Create &amp; Join Meeting
              </>
            )}
          </button>

          {!consentChecked && url.trim() && (
            <p className="text-center text-xs text-slate-500">Please check the consent box above to continue.</p>
          )}
        </form>
      </motion.div>
    </div>
  );
}
