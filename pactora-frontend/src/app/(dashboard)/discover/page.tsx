'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Compass, Search, Users, Building2, CheckCircle2, Clock, ArrowRight } from 'lucide-react';
import { workspacesApi } from '@/lib/api';
import { useWorkspace } from '@/hooks/useWorkspace';

export default function DiscoverWorkspacesPage() {
  const router = useRouter();
  const { setActiveWorkspaceId, refreshWorkspaces } = useWorkspace();

  const [items, setItems] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [industry, setIndustry] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await workspacesApi.discover({
        q: query.trim() || undefined,
        industry: industry.trim() || undefined,
      });
      setItems(Array.isArray(data) ? data : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [query, industry]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleJoinOrRequest(ws: any) {
    setBusyId(ws.id);
    setFeedback(null);
    try {
      const { data } = await workspacesApi.join(ws.id);
      if (data?.status === 'joined') {
        await refreshWorkspaces();
        setActiveWorkspaceId(ws.id);
        router.push('/dashboard');
        return;
      }
      setFeedback(`Access request sent to ${ws.name} administrators.`);
      await load();
    } catch (err: any) {
      setFeedback(err?.response?.data?.detail || 'Could not process workspace request.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="p-6 lg:p-10 max-w-6xl mx-auto space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">Organization Directory</p>
        <h1 className="text-2xl lg:text-3xl font-bold text-white mt-1 flex items-center gap-2.5">
          <Compass className="text-amber-400" size={26} /> Discover Workspaces
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Browse public organizations on NEXMEET. Private workspaces are hidden and require an invitation link.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2 relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search public workspaces by name or description..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#12100C] border border-white/10 text-sm text-white outline-none focus:border-amber-500/50"
          />
        </div>
        <input
          type="text"
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          placeholder="Filter by industry (e.g. Legal)"
          className="px-3.5 py-2.5 rounded-xl bg-[#12100C] border border-white/10 text-sm text-white outline-none focus:border-amber-500/50"
        />
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-200">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="text-sm text-slate-400">Searching public workspaces...</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-[#12100C]/70 border border-white/10 p-10 text-center text-sm text-slate-400">
          No public workspaces match your search yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((ws) => (
            <div
              key={ws.id}
              className="rounded-2xl bg-[#12100C]/90 border border-white/10 hover:border-amber-500/30 p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 shrink-0">
                      <Building2 size={18} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-white truncate">{ws.name}</h2>
                      <p className="text-[11px] text-slate-400 truncate">{ws.industry || 'General Organization'}</p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-slate-300 shrink-0">
                    {ws.join_policy === 'open' ? 'Open Join' : ws.join_policy === 'approval_required' ? 'Approval' : 'Invite Only'}
                  </span>
                </div>
                {ws.description && <p className="text-xs text-slate-400 line-clamp-2">{ws.description}</p>}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/5 text-xs">
                <span className="text-slate-400 inline-flex items-center gap-1">
                  <Users size={13} /> {ws.member_count} members
                </span>

                {ws.is_member ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveWorkspaceId(ws.id);
                      router.push('/dashboard');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 font-semibold cursor-pointer"
                  >
                    <CheckCircle2 size={13} /> Open
                  </button>
                ) : ws.pending_request ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 font-semibold">
                    <Clock size={13} /> Pending
                  </span>
                ) : ws.join_policy === 'invite_only' ? (
                  <span className="text-[11px] text-slate-500">Invite Only</span>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === ws.id}
                    onClick={() => handleJoinOrRequest(ws)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-amber-500 text-black font-semibold hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                  >
                    {ws.join_policy === 'open' ? 'Join' : 'Request Access'}
                    <ArrowRight size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
