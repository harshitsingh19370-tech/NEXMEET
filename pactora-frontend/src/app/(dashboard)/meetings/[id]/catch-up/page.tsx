'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  Zap,
  Loader2,
  Users,
  Bot,
} from 'lucide-react';
import { useMeetingStore } from '@/store/meetingStore';
import { meetingsApi } from '@/lib/api';
import { CatchUpSummary } from '@/types';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatMinutes(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  const m = Math.round(seconds / 60);
  return `${m} minute${m !== 1 ? 's' : ''}`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ── Sections ──────────────────────────────────────────────────────────────────

function SectionHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <div className="text-amber-400">{icon}</div>
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h2>
      <div className="flex-1 h-px bg-[#1C1810]" />
    </div>
  );
}

function SpeakerTimeline({ summary }: { summary: CatchUpSummary }) {
  if (summary.speaker_timeline.length === 0) return null;
  return (
    <div>
      <SectionHeader icon={<Users className="w-4 h-4" />} title="Speaker Timeline" />
      <div className="rounded-xl border border-amber-500/15 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[#1C1810]/60 border-b border-amber-500/15">
              <th className="text-left px-5 py-3 text-slate-400 font-medium text-xs">Speaker</th>
              <th className="text-left px-5 py-3 text-slate-400 font-medium text-xs">Time</th>
              <th className="text-left px-5 py-3 text-slate-400 font-medium text-xs">What they said</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {summary.speaker_timeline.map((entry, i) => (
              <motion.tr
                key={i}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.05 * i }}
                className="hover:bg-[#1C1810]/30 transition-colors"
              >
                <td className="px-5 py-3 text-white font-semibold whitespace-nowrap">{entry.speaker}</td>
                <td className="px-5 py-3 text-slate-500 whitespace-nowrap text-xs font-mono">
                  {formatTime(entry.from_time)} – {formatTime(entry.to_time)}
                </td>
                <td className="px-5 py-3 text-slate-300 text-sm leading-relaxed">{entry.summary}</td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function CatchUpPage() {
  const params = useParams<{ id: string }>();
  const meetingId = params.id;
  const router = useRouter();

  const { catchUpSummary, lastAcknowledgedSequence } = useMeetingStore();

  const [summary, setSummary] = useState<CatchUpSummary | null>(catchUpSummary);
  const [loading, setLoading] = useState(!catchUpSummary);
  const [error, setError] = useState<string | null>(null);

  // Try to load from API if not in store
  useEffect(() => {
    if (catchUpSummary) {
      setSummary(catchUpSummary);
      setLoading(false);
      return;
    }

    async function fetchCatchUp() {
      setLoading(true);
      try {
        // Request a catch-up from the API starting from sequence 0
        const { data } = await meetingsApi.requestCatchUp(meetingId, 0);
        setSummary(data);
      } catch (e: any) {
        setError(e?.response?.data?.detail ?? 'Could not load catch-up summary.');
      } finally {
        setLoading(false);
      }
    }

    fetchCatchUp();
  }, [meetingId, catchUpSummary]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0F1A] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl bg-amber-500 text-black/20 border border-amber-500/30 flex items-center justify-center mx-auto">
              <Bot className="w-8 h-8 text-amber-400" />
            </div>
            <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#110F0A] border border-amber-500/30 flex items-center justify-center">
              <Loader2 className="w-3 h-3 text-amber-400 animate-spin" />
            </div>
          </div>
          <p className="text-slate-400 text-sm">Loading catch-up summary…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#0B0F1A] flex items-center justify-center">
        <div className="text-center space-y-4 max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto">
            <Clock className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-white font-semibold text-lg">Could not load summary</h2>
          <p className="text-slate-400 text-sm">{error}</p>
          <button
            onClick={() => router.push(`/meetings/${meetingId}`)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-black hover:bg-amber-400 text-white text-sm font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Meeting
          </button>
        </div>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="min-h-screen bg-[#0B0F1A] flex items-center justify-center">
        <div className="text-center space-y-4 max-w-sm">
          <Clock className="w-12 h-12 text-slate-700 mx-auto" />
          <p className="text-slate-400">No catch-up summary available.</p>
          <button
            onClick={() => router.push(`/meetings/${meetingId}`)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-black hover:bg-amber-400 text-white text-sm font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Meeting
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0F1A] text-white">
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-8">

        {/* Back link */}
        <button
          onClick={() => router.push(`/meetings/${meetingId}`)}
          className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors text-sm group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
          Back to Meeting
        </button>

        {/* Header card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-6"
        >
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500 text-black/20 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Clock className="w-7 h-7 text-amber-400" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-amber-400 font-semibold mb-1">Catch-Up Summary</p>
              <h1 className="text-2xl font-bold text-white">
                You were away for {formatMinutes(summary.missed_duration_seconds)}
              </h1>
              <p className="text-slate-400 text-sm mt-1">
                Covering segments {summary.from_sequence}–{summary.to_sequence} •{' '}
                {new Date(summary.generated_at).toLocaleString()}
              </p>
            </div>
          </div>
        </motion.div>

        {/* Summary prose */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="rounded-2xl border border-amber-500/15 bg-[#110F0A]/60 p-6"
        >
          <SectionHeader icon={<Bot className="w-4 h-4" />} title="Quick Summary" />
          <p className="text-slate-300 leading-relaxed">{summary.summary}</p>

          {summary.topics.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {summary.topics.map((topic, i) => (
                <span
                  key={i}
                  className="px-3 py-1 rounded-full text-xs font-medium bg-[#1C1810] border border-amber-500/20 text-slate-300"
                >
                  {topic}
                </span>
              ))}
            </div>
          )}
        </motion.div>

        {/* Speaker timeline */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
          className="rounded-2xl border border-amber-500/15 bg-[#110F0A]/60 p-6"
        >
          <SpeakerTimeline summary={summary} />
        </motion.div>

        {/* Decisions */}
        {summary.decisions.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16 }}
            className="rounded-2xl border border-amber-500/15 bg-[#110F0A]/60 p-6"
          >
            <SectionHeader icon={<CheckCircle2 className="w-4 h-4" />} title="Decisions Made" />
            <ul className="space-y-2">
              {summary.decisions.map((d, i) => (
                <motion.li
                  key={i}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.05 * i }}
                  className="flex items-start gap-3"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-slate-300 text-sm leading-relaxed">{d}</span>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        )}

        {/* Action items */}
        {summary.action_items.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="rounded-2xl border border-amber-500/15 bg-[#110F0A]/60 p-6"
          >
            <SectionHeader icon={<Zap className="w-4 h-4" />} title="Action Items" />
            <ul className="space-y-2.5">
              {summary.action_items.map((item, i) => (
                <motion.li
                  key={i}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.05 * i }}
                  className="flex items-start gap-3 p-3 rounded-xl bg-[#1C1810]/50 border border-amber-500/20/50"
                >
                  <Zap className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-slate-200 text-sm font-medium">{item.title}</p>
                    <div className="flex flex-wrap gap-3 mt-1 text-xs text-slate-500">
                      {item.owner && <span>👤 {item.owner}</span>}
                      {item.due_date && <span>📅 {item.due_date}</span>}
                      {item.priority && (
                        <span className={`font-medium ${
                          item.priority === 'high' ? 'text-red-400' :
                          item.priority === 'medium' ? 'text-amber-400' : 'text-slate-400'
                        }`}>
                          {item.priority.charAt(0).toUpperCase() + item.priority.slice(1)} priority
                        </span>
                      )}
                    </div>
                  </div>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        )}

        {/* CTA row */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.28 }}
          className="flex flex-col sm:flex-row gap-3 pb-6"
        >
          <button
            onClick={() => router.push(`/meetings/${meetingId}`)}
            className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500 text-black hover:bg-amber-400 text-white font-semibold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Resume Live Meeting
          </button>
          <button
            onClick={() => router.push(`/meetings/${meetingId}/summary`)}
            className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-[#1C1810] hover:bg-slate-700 border border-amber-500/20 text-slate-300 font-semibold transition-colors"
          >
            View Full Summary
          </button>
        </motion.div>

      </div>
    </div>
  );
}
