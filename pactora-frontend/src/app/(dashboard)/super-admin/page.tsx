'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Crown, Users, Building2, Video, Film, ShieldAlert, Activity, RefreshCw } from 'lucide-react';
import { superAdminApi, subscriptionApi } from '@/lib/api';

export default function SuperAdminPortalPage() {
  const [dashboard, setDashboard] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [userSearch, setUserSearch] = useState('');
  const [freeMaxMembers, setFreeMaxMembers] = useState<number>(10);
  const [freeMinutes, setFreeMinutes] = useState<number>(600);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, uRes, wRes, pRes, aRes, hRes] = await Promise.all([
        superAdminApi.dashboard(),
        superAdminApi.users(userSearch || undefined),
        superAdminApi.workspaces(),
        subscriptionApi.plans(),
        superAdminApi.auditLogs(50),
        superAdminApi.integrationHealth(),
      ]);
      setDashboard(dRes.data);
      setUsers(uRes.data || []);
      setWorkspaces(wRes.data || []);
      setPlans(pRes.data || []);
      setAuditLogs(aRes.data || []);
      setHealth(hRes.data);

      const freePlan = (pRes.data || []).find((p: any) => p.code === 'FREE');
      if (freePlan?.limits) {
        setFreeMaxMembers(freePlan.limits.max_members);
        setFreeMinutes(freePlan.limits.monthly_meeting_minutes);
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Super Admin access required.');
    } finally {
      setLoading(false);
    }
  }, [userSearch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function toggleUser(userId: string, currentActive: boolean) {
    await superAdminApi.updateUserStatus(userId, !currentActive);
    await loadAll();
  }

  async function toggleWorkspace(wsId: string, currentStatus: string) {
    await superAdminApi.updateWorkspaceStatus(wsId, currentStatus === 'active' ? 'suspended' : 'active');
    await loadAll();
  }

  async function saveFreePlanLimits() {
    await superAdminApi.updatePlanLimits('FREE', {
      max_members: freeMaxMembers,
      monthly_meeting_minutes: freeMinutes,
    });
    await loadAll();
  }

  if (loading && !dashboard) {
    return <div className="p-8 text-sm text-slate-400">Loading Super Admin Portal...</div>;
  }

  if (error) {
    return (
      <div className="p-8 max-w-xl mx-auto">
        <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-6 text-center space-y-2">
          <ShieldAlert className="mx-auto text-red-400" size={28} />
          <h1 className="text-lg font-bold text-white">Protected Super Admin Portal</h1>
          <p className="text-xs text-red-300">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300">
            <Crown size={22} />
          </div>
          <div>
            <p className="text-xs uppercase tracking-widest text-amber-400 font-semibold">Platform Governance</p>
            <h1 className="text-2xl font-bold text-white">NEXMEET Super Admin Portal</h1>
          </div>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 border border-white/10 cursor-pointer"
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Metrics */}
      {dashboard && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-[#12100C] border border-white/10 p-4">
            <p className="text-xs text-slate-400 flex items-center gap-1.5"><Users size={13} /> Users (Active)</p>
            <p className="text-2xl font-bold text-white mt-1">{dashboard.total_registered_users} <span className="text-xs text-emerald-400">({dashboard.active_users})</span></p>
          </div>
          <div className="rounded-2xl bg-[#12100C] border border-white/10 p-4">
            <p className="text-xs text-slate-400 flex items-center gap-1.5"><Building2 size={13} /> Workspaces (7d New)</p>
            <p className="text-2xl font-bold text-white mt-1">{dashboard.total_workspaces} <span className="text-xs text-amber-300">(+{dashboard.new_workspace_registrations_7d})</span></p>
          </div>
          <div className="rounded-2xl bg-[#12100C] border border-white/10 p-4">
            <p className="text-xs text-slate-400 flex items-center gap-1.5"><Video size={13} /> Meetings / Teams</p>
            <p className="text-2xl font-bold text-white mt-1">{dashboard.total_meetings} / {dashboard.total_active_teams}</p>
          </div>
          <div className="rounded-2xl bg-[#12100C] border border-white/10 p-4">
            <p className="text-xs text-slate-400 flex items-center gap-1.5"><Film size={13} /> Recordings / Duration</p>
            <p className="text-2xl font-bold text-white mt-1">{dashboard.total_recordings} <span className="text-xs text-slate-400">({Math.round((dashboard.total_meeting_duration_seconds || 0) / 60)}m)</span></p>
          </div>
        </div>
      )}

      {/* Integration Health + Free Plan Limits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#12100C] border border-white/10 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2"><Activity size={16} className="text-amber-400" /> Integration Health</h2>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">Database: <span className="text-emerald-400 font-semibold">{health?.database}</span></div>
            <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">Vachana Speech: <span className={health?.vachana_speech_configured ? 'text-emerald-400' : 'text-red-400'}>{health?.vachana_speech_configured ? 'Connected' : 'Missing'}</span></div>
            <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">Recall.ai: <span className={health?.recall_ai_configured ? 'text-emerald-400' : 'text-amber-400'}>{health?.recall_ai_configured ? 'Configured' : 'Missing'}</span></div>
            <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">OpenAI LLM: <span className={health?.openai_configured ? 'text-emerald-400' : 'text-red-400'}>{health?.openai_configured ? 'Configured' : 'Missing'}</span></div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#12100C] border border-amber-500/20 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Configure FREE Plan Limits</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Max Members</label>
              <input type="number" value={freeMaxMembers} onChange={(e) => setFreeMaxMembers(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-white" />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Monthly Meeting Minutes</label>
              <input type="number" value={freeMinutes} onChange={(e) => setFreeMinutes(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-white" />
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">Available Plans: {plans.map((p) => p.code).join(', ')}</span>
            <button type="button" onClick={saveFreePlanLimits} className="px-4 py-2 rounded-xl bg-amber-500 text-black font-semibold text-xs cursor-pointer">
              Save Free Limits
            </button>
          </div>
        </div>
      </div>

      {/* Workspaces Table */}
      <div className="rounded-2xl bg-[#12100C] border border-white/10 p-6 space-y-4">
        <h2 className="text-base font-semibold text-white">Workspaces ({workspaces.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-white/10">
              <tr>
                <th className="py-2 pr-4">Workspace</th>
                <th className="py-2 pr-4">Plan</th>
                <th className="py-2 pr-4">Members</th>
                <th className="py-2 pr-4">Meetings</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {workspaces.map((ws) => (
                <tr key={ws.id}>
                  <td className="py-2.5 pr-4 font-medium text-white">{ws.name} <span className="text-slate-500">/{ws.slug}</span></td>
                  <td className="py-2.5 pr-4 text-amber-300">{ws.plan}</td>
                  <td className="py-2.5 pr-4">{ws.member_count}</td>
                  <td className="py-2.5 pr-4">{ws.meeting_count}</td>
                  <td className="py-2.5 pr-4">
                    <span className={ws.status === 'active' ? 'text-emerald-400' : 'text-red-400'}>{ws.status}</span>
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleWorkspace(ws.id, ws.status)}
                      className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer"
                    >
                      {ws.status === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Users Table */}
      <div className="rounded-2xl bg-[#12100C] border border-white/10 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white">Users ({users.length})</h2>
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search users by name or email..."
            className="px-3.5 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white w-64"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-white/10">
              <tr>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Email</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Workspaces</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4 text-white font-medium">{u.name}</td>
                  <td className="py-2.5 pr-4 text-slate-400">{u.email}</td>
                  <td className="py-2.5 pr-4 text-amber-300">{u.role}</td>
                  <td className="py-2.5 pr-4">{u.workspace_count}</td>
                  <td className="py-2.5 pr-4">
                    <span className={u.is_active ? 'text-emerald-400' : 'text-red-400'}>
                      {u.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    {u.role !== 'SUPER_ADMIN' && (
                      <button
                        type="button"
                        onClick={() => toggleUser(u.id, u.is_active)}
                        className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer"
                      >
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="rounded-2xl bg-[#12100C] border border-white/10 p-6 space-y-3">
        <h2 className="text-base font-semibold text-white">Platform Audit Logs ({auditLogs.length})</h2>
        <div className="space-y-1.5 max-h-64 overflow-y-auto text-xs">
          {auditLogs.map((ev) => (
            <div key={ev.id} className="flex items-center justify-between gap-4 px-3 py-2 rounded-xl bg-black/30 border border-white/5">
              <span className="font-mono text-amber-300">{ev.event_type}</span>
              <span className="text-slate-400 truncate flex-1">{JSON.stringify(ev.details)}</span>
              <span className="text-slate-500 shrink-0">{new Date(ev.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
