'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Users, Link2, Copy, Check, Trash2, Shield, Crown, CreditCard, RefreshCw } from 'lucide-react';
import { workspacesApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

export default function WorkspaceTeamPage() {
  const params = useParams<{ id: string }>();
  const workspaceId = params?.id;
  const { user } = useAuthStore();

  const [workspace, setWorkspace] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [subscription, setSubscription] = useState<any>(null);
  const [usage, setUsage] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [expiresHours, setExpiresHours] = useState(168);
  const [maxUses, setMaxUses] = useState(25);
  const [transferTarget, setTransferTarget] = useState('');
  const [joinRequests, setJoinRequests] = useState<any[]>([]);

  const loadAll = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setError(null);
    try {
      const [wsRes, memRes, subRes, useRes] = await Promise.all([
        workspacesApi.get(workspaceId),
        workspacesApi.members(workspaceId),
        workspacesApi.getSubscription(workspaceId),
        workspacesApi.getUsage(workspaceId),
      ]);
      setWorkspace(wsRes.data);
      setMembers(memRes.data || []);
      setSubscription(subRes.data);
      setUsage(useRes.data);

      if (['WORKSPACE_OWNER', 'WORKSPACE_ADMIN'].includes(wsRes.data?.my_role)) {
        const [invRes, reqRes] = await Promise.all([
          workspacesApi.listInvitations(workspaceId),
          workspacesApi.joinRequests(workspaceId).catch(() => ({ data: [] })),
        ]);
        setInvitations(invRes.data || []);
        setJoinRequests(reqRes.data || []);
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load workspace team.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isOwner = workspace?.my_role === 'WORKSPACE_OWNER';
  const isAdminOrOwner = isOwner || workspace?.my_role === 'WORKSPACE_ADMIN';

  async function handleGenerateInvite() {
    if (!workspaceId) return;
    setError(null);
    try {
      const { data } = await workspacesApi.createInvitation(workspaceId, {
        role: 'TEAM_MEMBER',
        expires_in_hours: expiresHours,
        max_uses: maxUses,
      });
      const fullUrl = `${window.location.origin}${data.invite_path}`;
      setGeneratedLink(fullUrl);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to create invitation link.');
    }
  }

  async function handleCopy() {
    if (!generatedLink) return;
    await navigator.clipboard.writeText(generatedLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRevoke(invId: string) {
    if (!workspaceId) return;
    await workspacesApi.revokeInvitation(workspaceId, invId);
    await loadAll();
  }

  async function handleRoleChange(userId: string, role: string) {
    if (!workspaceId) return;
    setError(null);
    try {
      await workspacesApi.updateMemberRole(workspaceId, userId, role);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Role update failed.');
    }
  }

  async function handleRemove(userId: string) {
    if (!workspaceId) return;
    setError(null);
    try {
      await workspacesApi.removeMember(workspaceId, userId);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to remove member.');
    }
  }

  async function handleTransferOwnership() {
    if (!workspaceId || !transferTarget) return;
    if (!window.confirm('Transfer workspace ownership? You will become a Workspace Admin.')) return;
    setError(null);
    try {
      await workspacesApi.transferOwnership(workspaceId, transferTarget, true);
      setTransferTarget('');
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Ownership transfer failed.');
    }
  }

  if (loading) {
    return <div className="p-8 text-sm text-slate-400">Loading team management...</div>;
  }

  async function handleReviewRequest(requestId: string, decision: 'approve' | 'reject') {
    if (!workspaceId) return;
    await workspacesApi.reviewJoinRequest(workspaceId, requestId, decision);
    await loadAll();
  }

  return (
    <div className="p-6 lg:p-10 max-w-6xl mx-auto space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">Workspace Team</p>
          <h1 className="text-2xl font-bold text-white mt-1">{workspace?.name || 'Workspace'}</h1>
          <p className="text-xs text-slate-400 mt-1">
            Your role: <span className="text-amber-300 font-semibold">{workspace?.my_role}</span> · Status:{' '}
            <span className="uppercase">{workspace?.status}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 border border-white/10"
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>
      )}

      {/* Subscription & Limits */}
      {subscription && (
        <div className="rounded-2xl bg-[#12100C]/90 border border-amber-500/20 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300">
              <CreditCard size={18} />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">
                {subscription.plan_code} Plan ({subscription.status})
              </p>
              <p className="text-xs text-slate-400">
                Members: {usage?.usage?.members ?? members.length} / {subscription.limits?.max_members} · Meeting mins/mo:{' '}
                {subscription.limits?.monthly_meeting_minutes} · AI Copilot: {subscription.limits?.max_ai_copilot_requests}
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            Free Tier Active
          </span>
        </div>
      )}

      {/* Invite Members */}
      {isAdminOrOwner && (
        <div className="rounded-2xl bg-[#12100C]/90 border border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Link2 size={18} className="text-amber-400" />
            <h2 className="text-base font-semibold text-white">Shareable Team Invitation Link</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Invited Role</label>
              <input
                type="text"
                readOnly
                value="TEAM_MEMBER"
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Expiry (Hours)</label>
              <input
                type="number"
                min={1}
                max={720}
                value={expiresHours}
                onChange={(e) => setExpiresHours(Number(e.target.value) || 168)}
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Max Uses</label>
              <input
                type="number"
                min={1}
                max={500}
                value={maxUses}
                onChange={(e) => setMaxUses(Number(e.target.value) || 25)}
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleGenerateInvite}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-black font-semibold text-xs hover:bg-amber-400 cursor-pointer"
          >
            Generate Invitation Link
          </button>

          {generatedLink && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-black/50 border border-amber-500/30">
              <input
                readOnly
                value={generatedLink}
                className="flex-1 bg-transparent text-xs text-amber-200 outline-none"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-semibold cursor-pointer"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}

          {invitations.length > 0 && (
            <div className="pt-2 space-y-2">
              <p className="text-xs font-medium text-slate-400">Invitation History</p>
              <div className="space-y-2">
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/5 text-xs"
                  >
                    <div className="space-x-3">
                      <span className="font-mono text-amber-300">{inv.token_prefix}…</span>
                      <span className="text-slate-400">Role: {inv.role}</span>
                      <span className="text-slate-400">
                        Uses: {inv.use_count}/{inv.max_uses ?? '∞'}
                      </span>
                      <span className={inv.is_revoked ? 'text-red-400' : 'text-emerald-400'}>
                        {inv.is_revoked ? 'Revoked' : 'Active'}
                      </span>
                    </div>
                    {!inv.is_revoked && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(inv.id)}
                        className="text-red-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 size={13} /> Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pending Join Requests */}
      {isAdminOrOwner && joinRequests.length > 0 && (
        <div className="rounded-2xl bg-[#12100C]/90 border border-amber-500/25 p-6 space-y-3">
          <h2 className="text-base font-semibold text-white">Pending Join Requests ({joinRequests.length})</h2>
          <div className="space-y-2">
            {joinRequests.map((req) => (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-black/40 border border-white/10 text-xs">
                <div>
                  <p className="font-semibold text-white">{req.name} <span className="text-slate-400">({req.email})</span></p>
                  {req.message && <p className="text-slate-400 mt-0.5">{req.message}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleReviewRequest(req.id, 'approve')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 font-semibold cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReviewRequest(req.id, 'reject')}
                    className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 font-semibold cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Members Table */}
      <div className="rounded-2xl bg-[#12100C]/90 border border-white/10 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users size={18} className="text-amber-400" />
          <h2 className="text-base font-semibold text-white">Team Members ({members.length})</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-white/10">
              <tr>
                <th className="py-2.5 pr-4">Member</th>
                <th className="py-2.5 pr-4">Email</th>
                <th className="py-2.5 pr-4">Role</th>
                <th className="py-2.5 pr-4">Joined</th>
                {isAdminOrOwner && <th className="py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {members.map((m) => (
                <tr key={m.user_id} className="text-slate-200">
                  <td className="py-3 pr-4 font-medium text-white">{m.name}</td>
                  <td className="py-3 pr-4 text-slate-400">{m.email}</td>
                  <td className="py-3 pr-4">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-semibold">
                      {m.role === 'WORKSPACE_OWNER' ? <Crown size={11} /> : <Shield size={11} />}
                      {m.role}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-slate-400">{new Date(m.joined_at).toLocaleDateString()}</td>
                  {isAdminOrOwner && (
                    <td className="py-3 text-right space-x-2">
                      {m.role !== 'WORKSPACE_OWNER' && m.user_id !== user?.id && (
                        <>
                          {isOwner && (
                            <select
                              value={m.role}
                              onChange={(e) => handleRoleChange(m.user_id, e.target.value)}
                              className="px-2 py-1 rounded-lg bg-black/50 border border-white/10 text-xs text-white"
                            >
                              <option value="TEAM_MEMBER">TEAM_MEMBER</option>
                              <option value="WORKSPACE_ADMIN">WORKSPACE_ADMIN</option>
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemove(m.user_id)}
                            className="px-2.5 py-1 rounded-lg bg-red-500/15 text-red-300 hover:bg-red-500/25 cursor-pointer"
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Ownership Transfer */}
        {isOwner && members.some((m) => m.user_id !== user?.id) && (
          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-300 font-medium">Transfer Ownership:</span>
            <select
              value={transferTarget}
              onChange={(e) => setTransferTarget(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-xs text-white"
            >
              <option value="">Select member...</option>
              {members
                .filter((m) => m.user_id !== user?.id)
                .map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.name} ({m.email})
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!transferTarget}
              onClick={handleTransferOwnership}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              Confirm Transfer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
