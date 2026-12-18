'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Crown, Lock, User, Loader2, AlertCircle, ShieldCheck } from 'lucide-react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { NaxmeetLogo } from '@/components/ui/NaxmeetLogo';
import { authApi, usersApi } from '@/lib/api';
import { getFirebaseAuth } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';

export default function SuperAdminLoginPage() {
  const router = useRouter();
  const { setAuth } = useAuthStore();

  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needsMfa, setNeedsMfa] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(getFirebaseAuth(), loginId.trim(), password);
      const idToken = await cred.user.getIdToken(true);
      const { data } = await authApi.superAdminFirebaseLogin({
        id_token: idToken,
        ...(totpCode.trim() ? { totp_code: totpCode.trim() } : {}),
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('access_token', data.access_token);
        localStorage.setItem('refresh_token', data.refresh_token);
      }

      let userObj = data.user;
      if (!userObj) {
        const meRes = await usersApi.me();
        userObj = meRes.data;
      }

      if (userObj?.role !== 'SUPER_ADMIN') {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('access_token');
          localStorage.removeItem('refresh_token');
        }
        setError('Access denied: This login portal is restricted to Super Admin accounts.');
        return;
      }

      setAuth(userObj, data.access_token, data.refresh_token);
      router.push('/super-admin');
    } catch (err: any) {
      const fbCode = err?.code;
      if (fbCode && String(fbCode).startsWith('auth/')) {
        if (fbCode === 'auth/invalid-credential' || fbCode === 'auth/wrong-password' || fbCode === 'auth/user-not-found') {
          setError('Invalid Super Admin email or password in Firebase Authentication.');
        } else if (fbCode === 'auth/too-many-requests') {
          setError('Too many failed attempts. Please wait before trying again.');
        } else {
          setError(err?.message || 'Firebase authentication failed.');
        }
        return;
      }
      const detail = err?.response?.data?.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d: any) => d?.msg || JSON.stringify(d)).join(', ')
        : typeof detail === 'string'
        ? detail
        : err?.response?.data?.message || 'Invalid Super Admin credentials.';
      if (msg.includes('MFA_REQUIRED')) {
        setNeedsMfa(true);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080705] text-white flex items-center justify-center p-4">
      <motion.div
        className="w-full max-w-md bg-[#12100C]/95 backdrop-blur-xl border border-amber-500/30 rounded-3xl p-8 shadow-2xl shadow-amber-500/10"
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4 }}
      >
        <div className="text-center mb-7 space-y-3">
          <div className="flex justify-center">
            <NaxmeetLogo href="/" size="lg" />
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-semibold">
            <Crown size={13} />
            <span>Protected Super Admin Portal</span>
          </div>
          <h1 className="text-2xl font-bold text-white">Super Admin Sign In</h1>
          <p className="text-xs text-slate-400">
            Platform governance, workspace controls, subscription limits & audit logs
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 bg-red-500/10 border border-red-500/30 rounded-xl p-3.5 mb-5 text-red-300 text-xs">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Super Admin Login ID or Email
            </label>
            <div className="relative">
              <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="email"
                required
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="harshitsingh@nexmeet.com"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-black/50 border border-white/10 focus:border-amber-500/60 text-sm text-white outline-none"
              />
            </div>
          </div>

          {needsMfa && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                TOTP / Recovery Code
              </label>
              <input
                type="text"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="6-digit code or recovery code"
                className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/10 focus:border-amber-500/60 text-sm text-white outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
            <div className="relative">
              <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter Super Admin password"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-black/50 border border-white/10 focus:border-amber-500/60 text-sm text-white outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 text-black font-bold text-sm hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
            {loading ? 'Verifying Super Admin...' : 'Sign In to Super Admin Portal'}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-white/10 text-center">
          <Link href="/login" className="text-xs text-slate-400 hover:text-amber-300 transition-colors">
            Standard User / Workspace Login →
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
