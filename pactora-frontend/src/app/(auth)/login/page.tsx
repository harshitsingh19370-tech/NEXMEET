'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { NaxmeetLogo } from '@/components/ui/NaxmeetLogo';
import { motion } from 'framer-motion';
import { Mail, Lock, Loader2, AlertCircle, User, Building2, CheckCircle2, Crown } from 'lucide-react';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { authApi, usersApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

export default function LoginPage() {
  const router = useRouter();
  const { setAuth } = useAuthStore();

  const [mode, setMode] = useState<'personal' | 'team'>('personal');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await authApi.login({ email, password });
      if (typeof window !== 'undefined') {
        localStorage.setItem('access_token', data.access_token);
        localStorage.setItem('refresh_token', data.refresh_token);
        localStorage.setItem('nexmeet_experience_mode', mode);
        if (mode === 'personal') {
          localStorage.removeItem('nexmeet_active_workspace_id');
        }
      }
      let userObj = data.user;
      if (!userObj) {
        const meRes = await usersApi.me();
        userObj = meRes.data;
      }
      setAuth(userObj, data.access_token, data.refresh_token);

      if (mode === 'team') {
        router.push('/workspaces');
      } else {
        router.push('/dashboard');
      }
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d: any) => d?.msg || JSON.stringify(d)).join(', ')
        : typeof detail === 'string'
        ? detail
        : err?.response?.data?.message || 'Invalid email or password. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      className="bg-[#14110B]/85 backdrop-blur-xl border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-amber-500/5 max-w-xl w-full mx-auto"
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
    >
      {/* Brand */}
      <div className="text-center mb-6">
        <div className="flex justify-center">
          <NaxmeetLogo href="/" size="lg" />
        </div>
        <h1 className="text-2xl font-bold text-white mt-3">Welcome to NEXMEET</h1>
        <p className="text-xs text-slate-400 mt-1">
          Choose your experience — your single account works across both Personal and Team modes.
        </p>
      </div>

      {/* Dual Experience Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
        <button
          type="button"
          onClick={() => setMode('personal')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            mode === 'personal'
              ? 'bg-amber-500/15 border-amber-500/60 shadow-lg shadow-amber-500/10'
              : 'bg-black/35 border-white/10 hover:border-white/25'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center">
              <User size={16} />
            </span>
            {mode === 'personal' && <CheckCircle2 size={16} className="text-amber-400" />}
          </div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">Option A</p>
          <p className="text-sm font-bold text-white">Personal Account</p>
          <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
            Start your own meetings, manage recordings and use your personal AI meeting assistant.
          </p>
          <span className="inline-block mt-2.5 text-[11px] font-semibold text-amber-300">
            Continue as Personal User →
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMode('team')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            mode === 'team'
              ? 'bg-amber-500/15 border-amber-500/60 shadow-lg shadow-amber-500/10'
              : 'bg-black/35 border-white/10 hover:border-white/25'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="w-8 h-8 rounded-xl bg-white/10 text-amber-300 flex items-center justify-center">
              <Building2 size={16} />
            </span>
            {mode === 'team' && <CheckCircle2 size={16} className="text-amber-400" />}
          </div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">Option B</p>
          <p className="text-sm font-bold text-white">Workspace / Team</p>
          <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
            Create your team, join an organization and collaborate with teammates.
          </p>
          <span className="inline-block mt-2.5 text-[11px] font-semibold text-amber-300">
            Continue with Team →
          </span>
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/30 rounded-xl p-3.5 mb-5 text-red-400 text-xs">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Email or Login ID</label>
          <div className="relative">
            <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com or Login ID"
              className="input-field pl-10"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
          <div className="relative">
            <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="input-field pl-10"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full flex items-center justify-center gap-2 py-3 text-sm"
        >
          {loading && <Loader2 size={16} className="animate-spin" />}
          {loading
            ? 'Signing in...'
            : mode === 'personal'
            ? 'Continue as Personal User'
            : 'Continue with Team'}
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="mx-3 text-[11px] uppercase tracking-wider text-slate-500">or</span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <GoogleSignInButton mode={mode} onError={setError} />
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 mt-6 pt-4 border-t border-white/10">
        <span>
          Don&apos;t have an account?{' '}
          <Link href="/register" className="text-amber-400 hover:text-amber-300 font-semibold">
            Create one
          </Link>
        </span>
        <Link href="/super-admin/login" className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-300">
          <Crown size={12} /> Super Admin Login
        </Link>
      </div>
    </motion.div>
  );
}
