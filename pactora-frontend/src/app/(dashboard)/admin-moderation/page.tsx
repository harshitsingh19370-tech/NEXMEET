'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  Search,
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  Power,
  RefreshCw,
  AlertTriangle,
  Lock,
} from 'lucide-react';

import { moderationApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

const CATEGORIES = [
  'profanity',
  'personal_insults',
  'abusive_language',
  'harassment',
  'threatening_language',
  'hate_discriminatory',
  'sexual_harassment',
];

export default function AdminModerationPage() {
  const { user } = useAuthStore();
  const [analytics, setAnalytics] = useState<any>(null);
  const [wordsData, setWordsData] = useState<{ version: number; words: any[] }>({ version: 1, words: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [reviewFilter, setReviewFilter] = useState('all');

  // New word form
  const [newTerm, setNewTerm] = useState('');
  const [newLang, setNewLang] = useState('en');
  const [newCat, setNewCat] = useState('profanity');
  const [newSev, setNewSev] = useState<'low' | 'medium' | 'high'>('medium');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, wRes] = await Promise.all([
        moderationApi.getAdminAnalytics({
          q: q || undefined,
          category: categoryFilter,
          severity: severityFilter,
          language: languageFilter,
          review_status: reviewFilter,
        }),
        moderationApi.listWords(),
      ]);
      setAnalytics(aRes.data);
      setWordsData(wRes.data);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load moderation analytics.');
    } finally {
      setLoading(false);
    }
  }, [q, categoryFilter, severityFilter, languageFilter, reviewFilter]);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadAll();
    } else {
      setLoading(false);
    }
  }, [user?.role, loadAll]);

  const handleReview = async (id: string, status: 'confirmed_violation' | 'false_positive') => {
    try {
      await moderationApi.reviewDetection(id, status);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to update review status.');
    }
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTerm.trim()) return;
    try {
      await moderationApi.addWord({
        term: newTerm.trim(),
        language: newLang,
        category: newCat,
        default_severity: newSev,
      });
      setNewTerm('');
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to add word entry.');
    }
  };

  const handleToggleWord = async (w: any) => {
    try {
      await moderationApi.updateWord(w.id, { is_enabled: !w.is_enabled });
      await loadAll();
    } catch {}
  };

  const handleDeleteWord = async (id: string) => {
    try {
      await moderationApi.deleteWord(id);
      await loadAll();
    } catch {}
  };

  if (user && user.role !== 'admin') {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <div className="p-6 rounded-2xl bg-[#14110B] border border-red-500/30 text-red-300 flex items-center gap-3">
          <Lock className="w-5 h-5 shrink-0" />
          <div>
            <div className="font-semibold">Administrator Access Required</div>
            <div className="text-xs text-slate-400 mt-0.5">
              Only authorized administrators can view moderation analytics and manage restricted word lists.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Abusive Language Moderation</h1>
            <p className="text-sm text-slate-400">
              Real-time English, Hindi &amp; Hinglish detection analytics, false-positive review, and custom word lists.
            </p>
          </div>
        </div>
        <button
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1C1810] hover:bg-white/5 border border-white/10 text-xs text-slate-300 font-medium"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#110F0A] border border-amber-500/20">
          <div className="text-xs text-slate-400">Total Detected Incidents</div>
          <div className="text-2xl font-bold text-amber-300 mt-1">{analytics?.total_detections ?? 0}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[#110F0A] border border-red-500/25">
          <div className="text-xs text-slate-400">Confirmed Violations</div>
          <div className="text-2xl font-bold text-red-400 mt-1">{analytics?.confirmed_violations ?? 0}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[#110F0A] border border-emerald-500/20">
          <div className="text-xs text-slate-400">Marked False Positives</div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">{analytics?.false_positives ?? 0}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[#110F0A] border border-amber-500/20">
          <div className="text-xs text-slate-400">High Severity</div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{analytics?.by_severity?.high ?? 0}</div>
        </div>
      </div>

      {/* Breakdowns: Category, Severity, Speaker, Meeting */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-200">By Category</h2>
          {Object.entries(analytics?.by_category || {}).length === 0 ? (
            <div className="text-xs text-slate-500">No detections</div>
          ) : (
            Object.entries(analytics?.by_category || {}).map(([k, v]: any) => (
              <div key={k} className="flex justify-between text-xs">
                <span className="text-slate-300 capitalize">{k.replace(/_/g, ' ')}</span>
                <span className="font-mono text-amber-300">{v}</span>
              </div>
            ))
          )}
        </div>

        <div className="p-4 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-200">By Speaker</h2>
          {Object.entries(analytics?.by_speaker || {}).length === 0 ? (
            <div className="text-xs text-slate-500">No detections</div>
          ) : (
            Object.entries(analytics?.by_speaker || {}).map(([k, v]: any) => (
              <div key={k} className="flex justify-between text-xs">
                <span className="text-slate-300 truncate">{k}</span>
                <span className="font-mono text-amber-300">{v}</span>
              </div>
            ))
          )}
        </div>

        <div className="p-4 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-200">By Meeting</h2>
          {(analytics?.by_meeting || []).length === 0 ? (
            <div className="text-xs text-slate-500">No detections</div>
          ) : (
            (analytics?.by_meeting || []).map((m: any) => (
              <div key={m.meeting_id} className="flex justify-between text-xs gap-2">
                <span className="text-slate-300 truncate">{m.meeting_title}</span>
                <span className="font-mono text-amber-300 shrink-0">{m.total} (H:{m.high})</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Filters + Detection Timeline */}
      <div className="p-5 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search speaker, transcript, or term..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-slate-200">
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
          </select>
          <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-slate-200">
            <option value="all">All Severities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select value={languageFilter} onChange={(e) => setLanguageFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-slate-200">
            <option value="all">All Languages</option>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="hinglish">Hinglish</option>
          </select>
          <select value={reviewFilter} onChange={(e) => setReviewFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-slate-200">
            <option value="all">All Review States</option>
            <option value="pending_review">Pending Review</option>
            <option value="confirmed_violation">Confirmed Violation</option>
            <option value="false_positive">False Positive</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-3">Meeting &amp; Speaker</th>
                <th className="py-2 pr-3">Original Transcript</th>
                <th className="py-2 pr-3">Category / Sev</th>
                <th className="py-2 pr-3">Confidence</th>
                <th className="py-2 pr-3">Review Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {(analytics?.timeline || []).map((d: any) => (
                <tr key={d.id}>
                  <td className="py-3 pr-3">
                    <div className="font-semibold text-white">{d.speaker_name}</div>
                    <div className="text-[11px] text-slate-400">{d.meeting_title} · {d.language}</div>
                  </td>
                  <td className="py-3 pr-3 max-w-md">
                    <div className="text-slate-200">{d.original_text}</div>
                    <div className="text-[10px] text-amber-400 mt-0.5">Matched: {d.detected_term}</div>
                  </td>
                  <td className="py-3 pr-3">
                    <span className="capitalize text-slate-300">{d.category.replace(/_/g, ' ')}</span>
                    <div>
                      <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                        d.severity === 'high' ? 'bg-red-500/20 text-red-300' :
                        d.severity === 'medium' ? 'bg-amber-500/20 text-amber-300' :
                        'bg-slate-700 text-slate-300'
                      }`}>
                        {d.severity}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 pr-3 font-mono text-slate-300">{Math.round((d.confidence || 0) * 100)}%</td>
                  <td className="py-3 pr-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      d.review_status === 'confirmed_violation' ? 'bg-red-500/20 text-red-300' :
                      d.review_status === 'false_positive' ? 'bg-emerald-500/15 text-emerald-300' :
                      'bg-amber-500/15 text-amber-300'
                    }`}>
                      {d.review_status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      onClick={() => handleReview(d.id, 'confirmed_violation')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300"
                      title="Confirm Violation"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Confirm
                    </button>
                    <button
                      onClick={() => handleReview(d.id, 'false_positive')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300"
                      title="Mark False Positive"
                    >
                      <XCircle className="w-3 h-3" /> False Positive
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Custom Restricted Word List */}
      <div className="p-5 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-amber-200 uppercase tracking-wider">
            Custom Restricted Word List (v{wordsData.version})
          </h2>
        </div>

        <form onSubmit={handleAddWord} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={newTerm}
            onChange={(e) => setNewTerm(e.target.value)}
            placeholder="Restricted word or phrase..."
            className="md:col-span-4 px-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-white"
            required
          />
          <select value={newLang} onChange={(e) => setNewLang(e.target.value)} className="md:col-span-2 px-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-slate-200">
            <option value="en">English (en)</option>
            <option value="hi">Hindi (hi)</option>
            <option value="hinglish">Hinglish</option>
          </select>
          <select value={newCat} onChange={(e) => setNewCat(e.target.value)} className="md:col-span-2 px-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-slate-200">
            {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
          </select>
          <select value={newSev} onChange={(e) => setNewSev(e.target.value as any)} className="md:col-span-2 px-3 py-2 rounded-xl bg-[#1A160E] border border-amber-500/20 text-xs text-slate-200">
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <button
            type="submit"
            className="md:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Add Term
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {wordsData.words.map((w) => (
            <div
              key={w.id}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${
                w.is_enabled
                  ? 'bg-[#1A160E] border-amber-500/25 text-amber-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-500 line-through'
              }`}
            >
              <span className="font-mono font-semibold">{w.term}</span>
              <span className="text-[10px] text-slate-400">({w.language} · {w.default_severity})</span>
              <button onClick={() => handleToggleWord(w)} className="text-amber-400 hover:text-amber-300" title="Enable/Disable">
                <Power className="w-3 h-3" />
              </button>
              <button onClick={() => handleDeleteWord(w.id)} className="text-red-400 hover:text-red-300" title="Delete">
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
