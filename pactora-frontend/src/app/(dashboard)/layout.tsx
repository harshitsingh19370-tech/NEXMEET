'use client';

import { useState } from 'react';
import Link from 'next/link';
import { NaxmeetLogo } from '@/components/ui/NaxmeetLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  Video,
  Film,
  Settings,
  LogOut,
  Menu,
  X,
  Cpu,
  Shield,
  ShieldAlert,
  Building2,
  Users,
  Crown,
  ChevronDown,
  Plus,
  User as UserIcon,
  Compass,
  MessageSquare,
} from 'lucide-react';
import { useRequireAuth } from '@/hooks/useAuth';
import { WorkspaceProvider, useWorkspace } from '@/hooks/useWorkspace';

function DashboardShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useRequireAuth();
  const { workspaces, activeWorkspace, setActiveWorkspaceId } = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const initials = user?.name
    ? user.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : '??';

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isDeveloperOrAdmin = isSuperAdmin || user?.role === 'admin' || user?.role === 'developer';

  const navItems = [
    { href: '/dashboard', label: activeWorkspace ? 'Workspace Overview' : 'Personal Dashboard', icon: LayoutDashboard },
    { href: '/meetings/new', label: activeWorkspace ? 'Team Meetings' : 'Personal Meetings', icon: Video },
    ...(activeWorkspace
      ? [
          { href: `/workspaces/${activeWorkspace.id}/chat`, label: 'Team Chat', icon: MessageSquare },
          { href: `/workspaces/${activeWorkspace.id}/team`, label: 'Team Members', icon: Users },
        ]
      : []),
    { href: '/workspaces', label: 'Workspaces', icon: Building2 },
    { href: '/discover', label: 'Discover Workspaces', icon: Compass },
    { href: '/recordings', label: activeWorkspace ? 'Workspace Recordings' : 'My Recordings', icon: Film },
    ...(isDeveloperOrAdmin ? [{ href: '/mcp-developer', label: 'MCP Developer', icon: Cpu }] : []),
    ...(isSuperAdmin
      ? [
          { href: '/super-admin', label: 'Super Admin Portal', icon: Crown },
          { href: '/admin-security', label: 'Security & IPs', icon: Shield },
          { href: '/admin-moderation', label: 'Moderation', icon: ShieldAlert },
        ]
      : []),
    { href: '/settings', label: 'Settings', icon: Settings },
  ];

  const handleSelectWorkspace = (id: string | null) => {
    setActiveWorkspaceId(id);
    setSwitcherOpen(false);
    setMobileOpen(false);
    router.push('/dashboard');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-white/5">
        <NaxmeetLogo href="/dashboard" size="md" onClick={() => setMobileOpen(false)} />
      </div>

      {/* Workspace Switcher */}
      <div className="px-4 pt-4">
        <div className="relative">
          <button
            type="button"
            onClick={() => setSwitcherOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-amber-500/20 text-left transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 shrink-0">
                {activeWorkspace ? <Building2 size={14} /> : <UserIcon size={14} />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {activeWorkspace ? activeWorkspace.name : 'Personal Account'}
                </p>
                <p className="text-[10px] text-amber-300/80 uppercase tracking-wider truncate">
                  {activeWorkspace ? `${activeWorkspace.my_role} · ${activeWorkspace.plan}` : 'Personal Mode'}
                </p>
              </div>
            </div>
            <ChevronDown size={14} className="text-slate-400 shrink-0" />
          </button>

          {switcherOpen && (
            <div className="absolute left-0 right-0 mt-1.5 z-50 rounded-xl bg-[#14110C] border border-amber-500/25 shadow-2xl p-1.5 space-y-1">
              <button
                type="button"
                onClick={() => handleSelectWorkspace(null)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-left transition-colors ${
                  !activeWorkspace ? 'bg-amber-500/20 text-amber-300' : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <UserIcon size={14} />
                <span className="truncate font-medium">Personal Account</span>
              </button>

              {workspaces.length > 0 && (
                <div className="pt-1 border-t border-white/5 space-y-1 max-h-48 overflow-y-auto">
                  {workspaces.map((ws) => (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => handleSelectWorkspace(ws.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs text-left transition-colors ${
                        activeWorkspace?.id === ws.id
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span className="truncate font-medium">{ws.name}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">{ws.plan}</span>
                    </button>
                  ))}
                </div>
              )}

              <Link
                href="/workspaces"
                onClick={() => {
                  setSwitcherOpen(false);
                  setMobileOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-amber-300 hover:bg-amber-500/10 border-t border-white/5"
              >
                <Plus size={14} />
                <span>Create or Join Workspace</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + '/');
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                active
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <item.icon size={17} className={active ? 'text-amber-400' : ''} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* User + Logout */}
      <div className="px-4 py-5 border-t border-white/5 space-y-3">
        {user && (
          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-500 to-yellow-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user.name}</p>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
        )}
        <button
          onClick={logout}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all"
        >
          <LogOut size={16} />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080705] text-white flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-64 shrink-0 bg-[#0F0D09]/80 backdrop-blur-md border-r border-white/5 h-screen sticky top-0">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              className="fixed inset-0 bg-black/60 z-40 md:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              className="fixed left-0 top-0 bottom-0 w-72 bg-[#0F0D09] border-r border-white/5 z-50 md:hidden flex flex-col"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            >
              <SidebarContent />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile topbar */}
        <div className="md:hidden flex items-center justify-between px-4 py-4 border-b border-white/5 bg-[#0F0D09]/80 backdrop-blur-md">
          <NaxmeetLogo href="/dashboard" size="sm" />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="p-2 rounded-lg hover:bg-white/5 transition-colors"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Desktop top-right ThemeToggle */}
        <div className="hidden md:flex justify-end items-center px-6 pt-4">
          <ThemeToggle />
        </div>

        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider>
      <DashboardShell>{children}</DashboardShell>
    </WorkspaceProvider>
  );
}
