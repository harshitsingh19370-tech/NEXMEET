'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Shield,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Clock,
  Lock,
  RefreshCw,
  Power,
  Ban,
} from 'lucide-react';

import { securityApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

type ProtectionMode = 'DISABLED' | 'ADMIN_ONLY' | 'FULL_SERVER';

interface WhitelistEntry {
  id: string;
  cidr_or_ip: string;
  description: string;
  is_enabled: boolean;
  created_at: string | null;
  last_used_at: string | null;
}

interface BlockedAttempt {
  id: string;
  endpoint: string;
  mode: string;
  ip_masked: string;
  ip_hash?: string;
  timestamp: string;
}

const MODE_OPTIONS: Array<{ value: ProtectionMode; label: string; desc: string }> = [
  {
    value: 'DISABLED',
    label: 'Disabled',
    desc: 'No IP restrictions applied. Standard JWT, RBAC, and rate limiting remain active.',
  },
  {
    value: 'ADMIN_ONLY',
    label: 'Admin & MCP Only',
    desc: 'Restrict Admin Security, Rate-Limit Audit, and MCP Server APIs to whitelisted IPs.',
  },
  {
    value: 'FULL_SERVER',
    label: 'Full Server',
    desc: 'Restrict all protected REST, MCP, and WebSocket endpoints to whitelisted IPs (webhooks & public auth stay safe).',
  },
];

export default function AdminSecurityPage() {
  const { user } = useAuthStore();
  const [mode, setMode] = useState<ProtectionMode>('DISABLED');
  const [currentIp, setCurrentIp] = useState<string>('');
  const [emergencyConfigured, setEmergencyConfigured] = useState<boolean>(false);
  const [entries, setEntries] = useState<WhitelistEntry[]>([]);
  const [blocked, setBlocked] = useState<BlockedAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newIp, setNewIp] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wlRes, blkRes] = await Promise.all([
        securityApi.getIpWhitelist(),
        securityApi.listBlockedAttempts(50),
      ]);
      setMode(wlRes.data.mode);
      setCurrentIp(wlRes.data.current_client_ip || '');
      setEmergencyConfigured(Boolean(wlRes.data.emergency_recovery_configured));
      setEntries(wlRes.data.entries || []);
      setBlocked(blkRes.data.blocked_attempts || []);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load security settings (Admin privileges required).');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadData();
    } else {
      setLoading(false);
    }
  }, [user?.role, loadData]);

  const handleModeChange = async (nextMode: ProtectionMode) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await securityApi.updateMode(nextMode);
      setMode(res.data.mode);
      setNotice(`Protection mode updated to ${res.data.mode}.`);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not update protection mode.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIp.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await securityApi.addIpEntry({
        cidr_or_ip: newIp.trim(),
        description: newDesc.trim() || 'Authorized IP',
        is_enabled: true,
      });
      setNewIp('');
      setNewDesc('');
      setNotice('Whitelisted IP added successfully.');
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to add IP entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddMyIp = async () => {
    if (!currentIp) return;
    setNewIp(currentIp);
    setNewDesc('Current Admin Workstation');
  };

  const handleToggleEntry = async (entry: WhitelistEntry) => {
    setError(null);
    setNotice(null);
    try {
      await securityApi.updateIpEntry(entry.id, { is_enabled: !entry.is_enabled });
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Cannot toggle this IP entry.');
    }
  };

  const handleDeleteEntry = async (entry: WhitelistEntry) => {
    setError(null);
    setNotice(null);
    try {
      await securityApi.deleteIpEntry(entry.id);
      setNotice(`Removed ${entry.cidr_or_ip} from whitelist.`);
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Cannot delete this IP entry.');
    }
  };

  if (user && user.role !== 'admin') {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <div className="p-6 rounded-2xl bg-[#14110B] border border-red-500/30 text-red-300 flex items-center gap-3">
          <Lock className="w-5 h-5 shrink-0" />
          <div>
            <div className="font-semibold">Administrator Access Required</div>
            <div className="text-xs text-slate-400 mt-0.5">
              Only authorized superadmins can view or modify server IP whitelisting policies.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Shield className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Security &amp; IP Access Control</h1>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Enforce IPv4, IPv6, and CIDR whitelisting across Admin, MCP, and full server endpoints.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {currentIp && (
            <button
              onClick={handleQuickAddMyIp}
              className="px-3 py-2 rounded-xl bg-[#1C1810] hover:bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 font-medium transition-colors"
              title="Prefill Add IP form with your detected IP"
            >
              Your IP: <span className="font-mono font-semibold text-amber-200">{currentIp}</span> (Use)
            </button>
          )}
          <button
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1C1810] hover:bg-white/5 border border-white/10 text-xs text-slate-300 font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Protection Mode Selector */}
      <div className="p-5 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-amber-200 uppercase tracking-wider">Protection Mode</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Emergency recovery: {emergencyConfigured ? 'Configured via server environment' : 'Not configured in env'}
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
            mode === 'FULL_SERVER'
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
              : mode === 'ADMIN_ONLY'
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              : 'bg-slate-800 text-slate-400 border-slate-700'
          }`}>
            Active: {mode}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {MODE_OPTIONS.map((opt) => {
            const active = mode === opt.value;
            return (
              <button
                key={opt.value}
                disabled={saving}
                onClick={() => handleModeChange(opt.value)}
                className={`text-left p-4 rounded-xl border transition-all ${
                  active
                    ? 'bg-amber-500/15 border-amber-500/50 shadow-[0_0_20px_rgba(245,158,11,0.12)]'
                    : 'bg-[#18140D] border-white/10 hover:border-amber-500/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-sm font-semibold ${active ? 'text-amber-300' : 'text-white'}`}>
                    {opt.label}
                  </span>
                  {active && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
                </div>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Add IP Form */}
      <form onSubmit={handleAddEntry} className="p-5 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-3">
        <h2 className="text-sm font-semibold text-amber-200 uppercase tracking-wider">Add Whitelisted IP or CIDR</h2>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={newIp}
            onChange={(e) => setNewIp(e.target.value)}
            placeholder="e.g. 203.0.113.10, 10.0.0.0/8, or 2001:db8::/32"
            className="md:col-span-5 px-3.5 py-2.5 rounded-xl bg-[#1A160E] border border-amber-500/20 text-sm text-white font-mono placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            required
          />
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Description (e.g. Office VPN Gateway)"
            className="md:col-span-5 px-3.5 py-2.5 rounded-xl bg-[#1A160E] border border-amber-500/20 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            disabled={saving}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Add IP
          </button>
        </div>
      </form>

      {/* Whitelisted IPs Table */}
      <div className="p-5 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-amber-200 uppercase tracking-wider">
            Whitelisted IPs ({entries.length})
          </h2>
        </div>

        {entries.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            No IP entries configured yet. Add your IP above before enabling ADMIN_ONLY or FULL_SERVER mode.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-4">IP / CIDR</th>
                  <th className="py-2.5 pr-4">Description</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Created</th>
                  <th className="py-2.5 pr-4">Last Used</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-mono text-amber-200 font-medium">
                      <div className="flex items-center gap-2">
                        <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        {entry.cidr_or_ip}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-slate-300">{entry.description || '—'}</td>
                    <td className="py-3 pr-4">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        entry.is_enabled
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}>
                        {entry.is_enabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-400">
                      {entry.created_at ? new Date(entry.created_at).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-400">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-500" />
                        {entry.last_used_at ? new Date(entry.last_used_at).toLocaleString() : 'Never'}
                      </div>
                    </td>
                    <td className="py-3 text-right space-x-2">
                      <button
                        onClick={() => handleToggleEntry(entry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1C1810] hover:bg-amber-500/15 border border-amber-500/20 text-xs text-amber-300"
                        title={entry.is_enabled ? 'Disable IP' : 'Enable IP'}
                      >
                        <Power className="w-3 h-3" />
                        {entry.is_enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        onClick={() => handleDeleteEntry(entry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs text-red-300"
                        title="Remove IP"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Blocked Access Attempts */}
      <div className="p-5 rounded-2xl bg-[#110F0A] border border-amber-500/20 space-y-4">
        <div className="flex items-center gap-2">
          <Ban className="w-4 h-4 text-red-400" />
          <h2 className="text-sm font-semibold text-amber-200 uppercase tracking-wider">
            Blocked IP Access Attempts ({blocked.length})
          </h2>
        </div>

        {blocked.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500">No blocked IP attempts recorded.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-4">Masked IP</th>
                  <th className="py-2 pr-4">Endpoint</th>
                  <th className="py-2 pr-4">Mode</th>
                  <th className="py-2 pr-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {blocked.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 pr-4 font-mono text-red-300">{b.ip_masked}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-300">{b.endpoint}</td>
                    <td className="py-2.5 pr-4 text-amber-300">{b.mode}</td>
                    <td className="py-2.5 pr-4 text-slate-400">{new Date(b.timestamp).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
