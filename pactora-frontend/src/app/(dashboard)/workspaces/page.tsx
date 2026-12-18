'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, Plus, Link2, ArrowRight, Users, Video, Sparkles, CheckCircle2 } from 'lucide-react';
import { workspacesApi } from '@/lib/api';
import { useWorkspace } from '@/hooks/useWorkspace';

export default function WorkspacesHubPage() {
  const router = useRouter();
  const { workspaces, activeWorkspaceId, setActiveWorkspaceId, refreshWorkspaces } = useWorkspace();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [industry, setIndustry] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [joinPolicy, setJoinPolicy] = useState<'invite_only' | 'approval_required' | 'open'>('invite_only');
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  const [inviteInput, setInviteInput] = useState('');
  const [joinErr, setJoinErr] = useState<string | null>(null);

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreateErr(null);
    setCreating(true);
    try {
      const { data } = await workspacesApi.create({
        name: name.trim(),
        description: description.trim() || undefined,
        logo_url: logoUrl.trim() || undefined,
        industry: industry.trim() || undefined,
        visibility,
        join_policy: joinPolicy,
      });
      await refreshWorkspaces();
      setActiveWorkspaceId(data.id);
      router.push('/dashboard');
    } catch (err: any) {
      setCreateErr(err?.response?.data?.detail || 'Failed to create workspace.');
    } finally {
      setCreating(false);
    }
  }

  function handleOpenInvite(e: React.FormEvent) {
    e.preventDefault();
    setJoinErr(null);
    const raw = inviteInput.trim();
    if (!raw) {
      setJoinErr('Paste an invitation link or token.');
      return;
    }
    const token = raw.includes('/invite/') ? raw.split('/invite/').pop()?.split('?')[0] || '' : raw;
    if (!token) {
      setJoinErr('Invalid invitation link.');
      return;
    }
    router.push(`/invite/${token}`);
  }

  return (
    <div className="p-6 lg:p-10 max-w-6xl mx-auto space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">Multi-Tenant SaaS</p>
          <h1 className="text-2xl lg:text-3xl font-bold text-white mt-1">Workspaces & Personal Mode</h1>
          <p className="text-sm text-slate-400 mt-1">
            Start a personal meeting anytime, or create and join isolated team workspaces on the Free plan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setActiveWorkspaceId(null);
            router.push('/meetings/new');
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-white transition-colors"
        >
          <Video size={16} className="text-amber-400" />
          Option A: Start Personal Meeting
        </button>
      </div>

      {/* Option B: Create or Join Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateWorkspace}
          className="rounded-2xl bg-[#12100C]/90 border border-amber-500/20 p-6 space-y-4 shadow-xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300">
              <Plus size={18} />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Create a Workspace</h2>
              <p className="text-xs text-slate-400">Starts on the FREE plan · You become Workspace Owner</p>
            </div>
          </div>

          {createErr && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">{createErr}</div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Workspace Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Acme Legal Team"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:border-amber-500/50 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Description (Optional)</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What does this team collaborate on?"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:border-amber-500/50 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Logo / Avatar URL (Optional)</label>
              <input
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://example.com/logo.png"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:border-amber-500/50 outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Industry</label>
                <input
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="e.g. Legal, Tech"
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Visibility</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white outline-none"
                >
                  <option value="private">Private</option>
                  <option value="public">Public (Discoverable)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Join Policy</label>
                <select
                  value={joinPolicy}
                  onChange={(e) => setJoinPolicy(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white outline-none"
                >
                  <option value="invite_only">Invitation Only</option>
                  <option value="approval_required">Approval Required</option>
                  <option value="open">Open Join</option>
                </select>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 text-black font-semibold text-sm hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            <Sparkles size={16} />
            {creating ? 'Creating Workspace...' : 'Create Workspace (Free Plan)'}
          </button>
        </form>

        <form
          onSubmit={handleOpenInvite}
          className="rounded-2xl bg-[#12100C]/90 border border-white/10 p-6 flex flex-col justify-between space-y-4 shadow-xl"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/15 flex items-center justify-center text-amber-300">
                <Link2 size={18} />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">Join a Workspace</h2>
                <p className="text-xs text-slate-400">Paste an invitation link or token shared by a Workspace Admin</p>
              </div>
            </div>

            {joinErr && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">{joinErr}</div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Invitation Link or Token</label>
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="https://.../invite/abc123 or abc123"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:border-amber-500/50 outline-none"
              />
            </div>
            <p className="text-xs text-slate-400">
              Opening a link lets you review workspace details before you explicitly accept and join.
            </p>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <span>Review Invitation</span>
            <ArrowRight size={16} />
          </button>
        </form>
      </div>

      {/* Existing Workspaces */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Your Workspaces ({workspaces.length})</h2>
        {workspaces.length === 0 ? (
          <div className="rounded-2xl bg-[#12100C]/60 border border-white/10 p-8 text-center text-sm text-slate-400">
            You are currently in Personal Mode and have not joined or created any workspaces yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspaceId;
              return (
                <div
                  key={ws.id}
                  className={`rounded-2xl p-5 border transition-all flex flex-col justify-between space-y-4 ${
                    isActive
                      ? 'bg-amber-500/10 border-amber-500/40'
                      : 'bg-[#12100C]/80 border-white/10 hover:border-amber-500/25'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 shrink-0">
                          <Building2 size={16} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-white truncate">{ws.name}</h3>
                          <p className="text-[11px] text-slate-400 truncate">/{ws.slug}</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300">
                        {ws.plan}
                      </span>
                    </div>
                    {ws.description && <p className="text-xs text-slate-400 line-clamp-2">{ws.description}</p>}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-white/5">
                    <span className="inline-flex items-center gap-1">
                      <Users size={13} /> {ws.member_count} members
                    </span>
                    <span className="text-amber-300 font-medium">{ws.my_role}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveWorkspaceId(ws.id);
                        router.push('/dashboard');
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {isActive && <CheckCircle2 size={13} />}
                      {isActive ? 'Active Workspace' : 'Switch to Workspace'}
                    </button>
                    <Link
                      href={`/workspaces/${ws.id}/team`}
                      className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 font-medium"
                    >
                      Team
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
