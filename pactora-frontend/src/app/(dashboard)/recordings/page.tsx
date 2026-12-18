'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Film,
  Search,
  Download,
  Trash2,
  Play,
  Clock,
  Users,
  Calendar,
  Loader2,
  HardDrive,
  RefreshCw,
} from 'lucide-react';
import { recordingsApi } from '@/lib/api';
import { MeetingRecording } from '@/types';
import { showToast } from '@/components/ui';
import { useWorkspace } from '@/hooks/useWorkspace';

function formatDurationSec(sec?: number | null) {
  if (sec == null) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function formatBytes(bytes?: number | null) {
  if (!bytes) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const STATUS_STYLES: Record<string, string> = {
  completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  recording: 'bg-red-500/15 text-red-300 border-red-500/30',
  processing: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  starting: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  interrupted: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  failed: 'bg-red-500/15 text-red-400 border-red-500/30',
  waiting_for_consent: 'bg-slate-700/60 text-slate-300 border-white/10',
  not_started: 'bg-slate-700/60 text-slate-300 border-white/10',
};

export default function RecordingsLibraryPage() {
  const { activeWorkspace } = useWorkspace();
  const [recordings, setRecordings] = useState<MeetingRecording[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [dateFrom, setDateFrom] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadRecordings = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await recordingsApi.list({
        q: query || undefined,
        status: statusFilter,
        workspace_id: activeWorkspace?.id || undefined,
        sort,
        date_from: dateFrom || undefined,
      });
      setRecordings(Array.isArray(data) ? data : []);
    } catch {
      showToast({ type: 'error', message: 'Failed to load recordings' });
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter, sort, dateFrom]);

  useEffect(() => {
    loadRecordings();
  }, [loadRecordings]);

  useEffect(() => {
    const hasInProgress = recordings.some((r) =>
      r.status === 'starting' || r.status === 'recording' || r.status === 'processing' || (r.status === 'completed' && !r.has_file)
    );
    if (!hasInProgress) return;
    const id = setInterval(() => {
      loadRecordings();
    }, 15000);
    return () => clearInterval(id);
  }, [recordings, loadRecordings]);

  async function handleDownload(rec: MeetingRecording) {
    try {
      const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').trim().replace(/\/+$/, '');
      const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
      const res = await fetch(`${base}/api/recordings/${rec.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(rec.meeting_title || 'nexmeet-recording').replace(/\s+/g, '-')}.mp4`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast({ type: 'error', message: 'Recording file is not ready for download yet.' });
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await recordingsApi.delete(id);
      setRecordings((prev) => prev.filter((r) => r.id !== id));
      showToast({ type: 'success', message: 'Recording deleted.' });
    } catch {
      showToast({ type: 'error', message: 'Failed to delete recording.' });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Film className="w-6 h-6 text-amber-400" />
            My Meeting Recordings
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Watch, replay, search synchronized transcripts, and download authorized meeting recordings.
          </p>
        </div>
        <button
          onClick={loadRecordings}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1C1810] hover:bg-amber-500/15 border border-amber-500/25 text-xs font-semibold text-amber-300 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Sync Recordings
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-2xl bg-[#110F0A]/90 border border-amber-500/20">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by meeting or speaker..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#1C1810] border border-amber-500/20 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#1C1810] border border-amber-500/20 text-xs text-white focus:outline-none focus:border-amber-400"
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="recording">Recording</option>
          <option value="processing">Processing</option>
          <option value="interrupted">Interrupted</option>
          <option value="failed">Failed</option>
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#1C1810] border border-amber-500/20 text-xs text-white focus:outline-none focus:border-amber-400"
          title="Filter from date"
        />

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')}
          className="px-3 py-2 rounded-xl bg-[#1C1810] border border-amber-500/20 text-xs text-white focus:outline-none focus:border-amber-400"
        >
          <option value="newest">Sort: Newest First</option>
          <option value="oldest">Sort: Oldest First</option>
        </select>
      </div>

      {/* Recordings Grid */}
      {loading ? (
        <div className="py-16 flex items-center justify-center text-amber-400 gap-2 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading recordings…
        </div>
      ) : recordings.length === 0 ? (
        <div className="py-16 text-center rounded-2xl bg-[#110F0A]/70 border border-amber-500/15 space-y-2">
          <Film className="w-10 h-10 text-amber-500/40 mx-auto" />
          <p className="text-sm font-medium text-slate-300">No stored meeting recordings found</p>
          <p className="text-xs text-slate-500">
            Completed Google Meet / Zoom / Teams recordings from your authorized cloud agent appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recordings.map((rec) => (
            <motion.div
              key={rec.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl bg-[#12100B]/90 border border-amber-500/20 hover:border-amber-400/45 transition-all p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-white truncate">
                      {rec.meeting_title || 'Untitled Meeting'}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 mt-1">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-amber-400" />
                        {new Date(rec.created_at).toLocaleDateString()}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-400" />
                        {formatDurationSec(rec.duration_seconds)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <HardDrive className="w-3 h-3 text-amber-400" />
                        {formatBytes(rec.file_size_bytes)} · {rec.format.toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full border ${
                      STATUS_STYLES[rec.status] || STATUS_STYLES.not_started
                    }`}
                  >
                    {rec.status.replace(/_/g, ' ')}
                  </span>
                </div>

                {rec.participants && rec.participants.length > 0 && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{rec.participants.join(', ')}</span>
                  </div>
                )}

                {rec.error_message && (
                  <div className="text-[11px] text-amber-300/80 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5">
                    {rec.error_message}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/5">
                <Link
                  href={`/recordings/${rec.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  Open Recording
                </Link>
                <div className="flex items-center gap-2">
                  {rec.has_file && (
                    <button
                      onClick={() => handleDownload(rec)}
                      className="p-2 rounded-lg bg-[#1C1810] hover:bg-amber-500/15 border border-amber-500/20 text-amber-300 transition-colors"
                      title="Download MP4"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(rec.id)}
                    disabled={deletingId === rec.id}
                    className="p-2 rounded-lg bg-[#1C1810] hover:bg-red-500/15 border border-white/10 hover:border-red-500/30 text-slate-400 hover:text-red-400 transition-colors disabled:opacity-50"
                    title="Delete recording"
                  >
                    {deletingId === rec.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
