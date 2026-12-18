'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Video, Users, Globe2, CheckSquare, Plus, ExternalLink, Clock, Loader2, AlertCircle, UserCheck, Building2, Link2, Compass, Bell } from 'lucide-react';
import { meetingsApi, personalApi, usersApi, workspacesApi } from '@/lib/api';
import { useRequireAuth } from '@/hooks/useAuth';
import { useWorkspace } from '@/hooks/useWorkspace';
import { Meeting, PROVIDER_DISPLAY } from '@/types';

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

const STATS = [
  { label: 'Total Meetings', icon: Video, value: null, placeholder: '—', color: 'text-amber-400', bg: 'bg-amber-500/10' },
  { label: 'Active Now', icon: Users, value: 0, placeholder: '0', color: 'text-green-400', bg: 'bg-green-500/10' },
  { label: 'Languages Used', icon: Globe2, value: null, placeholder: '—', color: 'text-yellow-400', bg: 'bg-yellow-500/10' },
  { label: 'Tasks Completed', icon: CheckSquare, value: 0, placeholder: '0', color: 'text-amber-400', bg: 'bg-amber-500/10' },
];

function SkeletonCard() {
  return (
    <div className="bg-[#14110B]/60 border border-white/5 rounded-2xl p-5 animate-pulse space-y-3">
      <div className="flex justify-between items-start">
        <div className="h-5 w-40 bg-white/5 rounded" />
        <div className="h-6 w-20 bg-white/5 rounded-full" />
      </div>
      <div className="h-4 w-24 bg-white/5 rounded" />
      <div className="h-8 w-28 bg-white/5 rounded-lg mt-2" />
    </div>
  );
}

function StatusBadge({ status }: { status: Meeting['status'] }) {
  const map = {
    pending: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30',
    active: 'bg-green-500/15 text-green-400 border-green-500/30',
    ended: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
    failed: 'bg-red-500/15 text-red-400 border-red-500/30',
  };
  return (
    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${map[status]}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function DashboardPage() {
  const { user } = useRequireAuth();
  const { activeWorkspace } = useWorkspace();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [wsDashboard, setWsDashboard] = useState<any>(null);
  const [personalDash, setPersonalDash] = useState<any>(null);
  const [activity, setActivity] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    const tasks: Promise<any>[] = [
      meetingsApi.list(activeWorkspace?.id).then(({ data }) => setMeetings(Array.isArray(data) ? data : data.meetings ?? [])),
    ];
    if (activeWorkspace?.id) {
      setPersonalDash(null);
      tasks.push(workspacesApi.dashboard(activeWorkspace.id).then(({ data }) => setWsDashboard(data)).catch(() => setWsDashboard(null)));
    } else {
      setWsDashboard(null);
      tasks.push(personalApi.dashboard().then(({ data }) => setPersonalDash(data)).catch(() => setPersonalDash(null)));
    }
    if (user?.role === 'admin' || user?.role === 'SUPER_ADMIN') {
      tasks.push(usersApi.activity().then(({ data }) => setActivity(data)).catch(() => null));
    }
    Promise.all(tasks)
      .catch(() => setError('Could not load meetings.'))
      .finally(() => setLoading(false));
  }, [user?.role, activeWorkspace?.id]);

  const totalMeetings = meetings.length;
  const activeMeetings = meetings.filter((m) => m.status === 'active').length;

  const statsWithValues = STATS.map((s) => {
    if (s.label === 'Total Meetings') return { ...s, value: totalMeetings };
    if (s.label === 'Active Now') return { ...s, value: activeMeetings };
    return s;
  });

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-10">
      {/* Greeting */}
      <motion.div
        className="space-y-1"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <h1 className="text-3xl font-black text-white">
          {getGreeting()}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}! 👋
        </h1>
        <p className="text-slate-400 text-sm">
          {activeWorkspace
            ? `Active Workspace: ${activeWorkspace.name} (${activeWorkspace.my_role} · ${activeWorkspace.plan})`
            : 'Personal Account Mode — Start a personal meeting or create/join a workspace.'}
        </p>
      </motion.div>

      {/* Two Clear Choices in Personal Mode OR Workspace Banner */}
      {!activeWorkspace ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link
              href="/meetings/new"
              className="rounded-2xl bg-[#14110B]/90 border border-amber-500/25 hover:border-amber-500/50 p-5 flex items-center justify-between gap-4 transition-all"
            >
              <div>
                <p className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Option A</p>
                <h2 className="text-base font-bold text-white mt-0.5">Personal Meeting</h2>
                <p className="text-xs text-slate-400 mt-1">Start a private meeting with AI Copilot & recording.</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 shrink-0">
                <Video size={18} />
              </div>
            </Link>
            <Link
              href="/workspaces"
              className="rounded-2xl bg-[#14110B]/90 border border-white/10 hover:border-amber-500/40 p-5 flex items-center justify-between gap-4 transition-all"
            >
              <div>
                <p className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Option B</p>
                <h2 className="text-base font-bold text-white mt-0.5">Create / Join Team</h2>
                <p className="text-xs text-slate-400 mt-1">Launch a Free workspace or accept an invite.</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/15 flex items-center justify-center text-amber-300 shrink-0">
                <Building2 size={18} />
              </div>
            </Link>
            <Link
              href="/discover"
              className="rounded-2xl bg-[#14110B]/90 border border-white/10 hover:border-amber-500/40 p-5 flex items-center justify-between gap-4 transition-all"
            >
              <div>
                <p className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Explore</p>
                <h2 className="text-base font-bold text-white mt-0.5">Discover Workspaces</h2>
                <p className="text-xs text-slate-400 mt-1">Find public organizations to join or request access.</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/15 flex items-center justify-center text-amber-300 shrink-0">
                <Compass size={18} />
              </div>
            </Link>
          </div>

          {personalDash && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="rounded-2xl bg-[#14110B]/80 border border-white/10 p-4 space-y-1">
                <p className="text-slate-400">Pending Personal Tasks</p>
                <p className="text-xl font-bold text-white">{personalDash.pending_tasks?.length ?? 0}</p>
              </div>
              <div className="rounded-2xl bg-[#14110B]/80 border border-white/10 p-4 space-y-1">
                <p className="text-slate-400">Connected Workspaces</p>
                <p className="text-xl font-bold text-amber-300">{personalDash.connected_workspaces?.length ?? 0}</p>
              </div>
              <div className="rounded-2xl bg-[#14110B]/80 border border-white/10 p-4 space-y-1">
                <p className="text-slate-400 flex items-center gap-1"><Bell size={12} /> Notifications</p>
                <p className="text-xl font-bold text-white">{personalDash.notifications?.length ?? 0}</p>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-[#14110B]/90 border border-amber-500/25 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Building2 size={18} className="text-amber-400" />
              <h2 className="text-lg font-bold text-white">{activeWorkspace.name}</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300">{activeWorkspace.plan}</span>
            </div>
            <p className="text-xs text-slate-400">
              {activeWorkspace.member_count} team members · {wsDashboard?.pending_tasks?.length ?? 0} pending tasks · {wsDashboard?.recent_summaries?.length ?? 0} recent summaries
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              href={`/workspaces/${activeWorkspace.id}/team`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white"
            >
              <Link2 size={14} className="text-amber-400" /> Team & Invites
            </Link>
            <Link
              href="/meetings/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-bold hover:bg-amber-400"
            >
              <Plus size={14} /> New Team Meeting
            </Link>
          </div>
        </div>
      )}

      {/* Stats Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statsWithValues.map((stat, i) => (
          <motion.div
            key={stat.label}
            className="bg-[#14110B]/60 border border-white/5 rounded-2xl p-5"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.08, duration: 0.4 }}
          >
            <div className={`w-10 h-10 rounded-xl ${stat.bg} flex items-center justify-center mb-4`}>
              <stat.icon size={18} className={stat.color} />
            </div>
            <p className={`text-2xl font-black ${stat.color}`}>
              {stat.value !== null ? stat.value : stat.placeholder}
            </p>
            <p className="text-xs text-slate-500 mt-1">{stat.label}</p>
          </motion.div>
        ))}
      </div>

      {/* Recent Meetings */}
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Recent Meetings</h2>
          <Link
            href="/meetings/new"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-400 hover:to-yellow-500 transition-all shadow-lg shadow-amber-500/20"
          >
            <Plus size={15} /> Start New Meeting
          </Link>
        </div>

        {error && (
          <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-red-400 text-sm">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => <SkeletonCard key={i} />)}
          </div>
        ) : meetings.length === 0 ? (
          <motion.div
            className="text-center py-20 bg-[#14110B]/40 border border-white/5 rounded-2xl"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <Video size={40} className="mx-auto text-slate-600 mb-4" />
            <h3 className="text-lg font-semibold text-slate-300">No meetings yet</h3>
            <p className="text-sm text-slate-500 mt-1 mb-6">Start your first meeting and let NAXMEET handle the rest.</p>
            <Link
              href="/meetings/new"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-400 hover:to-yellow-500 transition-all"
            >
              <Plus size={15} /> Start New Meeting
            </Link>
          </motion.div>
        ) : (
          <div className="space-y-4">
            {meetings.map((meeting, i) => {
              const provider = PROVIDER_DISPLAY[meeting.provider] ?? { name: meeting.provider, color: '#D4AF37', icon: '📡' };
              const date = meeting.start_time
                ? new Date(meeting.start_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : new Date(meeting.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

              return (
                <motion.div
                  key={meeting.id}
                  className="group bg-[#14110B]/60 border border-white/5 hover:border-amber-500/20 rounded-2xl p-5 flex items-center justify-between gap-4 transition-all"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.06 }}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0"
                      style={{ background: `${provider.color}20` }}
                    >
                      {provider.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{meeting.title || 'Untitled Meeting'}</p>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="text-xs text-slate-500 font-medium" style={{ color: provider.color }}>
                          {provider.name}
                        </span>
                        <span className="text-slate-700">·</span>
                        <span className="flex items-center gap-1 text-xs text-slate-500">
                          <Clock size={11} /> {date}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <StatusBadge status={meeting.status} />
                    <Link
                      href={meeting.status === 'active' ? `/meetings/${meeting.id}` : `/meetings/${meeting.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-amber-500/30 text-amber-400 hover:bg-amber-400/10 transition-all"
                    >
                      {meeting.status === 'active' ? 'Join' : 'View'}
                      <ExternalLink size={12} />
                    </Link>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Users & Login Activity (Admin Only) */}
      {activity && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <UserCheck size={20} className="text-amber-400" />
              Users &amp; Login Activity
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                {activity.total_registered_users} Registered
              </span>
              <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                {activity.total_logins} Total Logins ({activity.unique_logged_in_users} Unique)
              </span>
              <span className="px-3 py-1 rounded-full bg-yellow-500/15 text-purple-300 border border-purple-500/30 font-semibold">
                {activity.today_logins} Today
              </span>
              {activity.last_login_at && (
                <span className="px-3 py-1 rounded-full bg-white/5 text-slate-300 border border-white/10">
                  Last: {new Date(activity.last_login_at + 'Z').toLocaleTimeString()}
                </span>
              )}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-[#14110B]/60 border border-white/5 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-300">Recent Logins</h3>
              {activity.recent_logins?.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No logins recorded yet since tracking was enabled.</p>
              ) : (
                <div className="divide-y divide-white/5 max-h-60 overflow-y-auto">
                  {activity.recent_logins.map((ev: any) => (
                    <div key={ev.id} className="py-2 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 font-medium truncate">{ev.name}</p>
                        <p className="text-slate-500 truncate">{ev.email}</p>
                      </div>
                      <span className="text-slate-400 shrink-0 ml-2">
                        {new Date(ev.timestamp + 'Z').toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#14110B]/60 border border-white/5 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-300">Registered Accounts ({activity.total_registered_users})</h3>
              <div className="divide-y divide-white/5 max-h-60 overflow-y-auto">
                {activity.users?.map((u: any) => (
                  <div key={u.id} className="py-2 flex items-center justify-between text-xs gap-2">
                    <div className="min-w-0">
                      <p className="text-slate-200 font-medium truncate">{u.name}</p>
                      <p className="text-slate-500 truncate">{u.email}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-amber-300 font-semibold">{u.login_count} logins</span>
                      <p className="text-slate-500 text-[10px]">
                        {u.last_login_at ? new Date(u.last_login_at + 'Z').toLocaleDateString() : 'Registered'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
