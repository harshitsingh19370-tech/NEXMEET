'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { NaxmeetLogo } from '@/components/ui/NaxmeetLogo';
import { motion } from 'framer-motion';
import { User, Mail, Lock, Globe2, Loader2, AlertCircle } from 'lucide-react';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { authApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { SUPPORTED_LANGUAGES } from '@/types';

export default function RegisterPage() {
  const router = useRouter();
  const { setAuth } = useAuthStore();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [language, setLanguage] = useState('en');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      await authApi.register({
        name,
        email,
        password,
        preferred_language: language,
      });
      const { data: loginData } = await authApi.login({ email, password });
      if (typeof window !== 'undefined') {
        localStorage.setItem('nexmeet_experience_mode', 'personal');
        localStorage.removeItem('nexmeet_active_workspace_id');
      }
      setAuth(loginData.user, loginData.access_token, loginData.refresh_token);
      router.push('/dashboard');
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        'Registration failed. Please try again.';
      setError(Array.isArray(msg) ? msg[0]?.msg ?? String(msg) : String(msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      className="bg-[#14110B]/80 backdrop-blur-xl border border-white/10 rounded-2xl p-8 shadow-2xl shadow-amber-500/5"
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
    >
      {/* Brand */}
      <div className="text-center mb-8">
        <div className="flex justify-center">
          <NaxmeetLogo href="/" size="lg" />
        </div>
        <h1 className="text-2xl font-bold text-white mt-4">Create your account</h1>
        <p className="text-sm text-slate-400 mt-1">Free forever for small teams</p>
      </div>

      {/* Error */}
      {error && (
        <motion.div
          className="flex items-start gap-3 bg-red-500/10 border border-red-500/30 rounded-xl p-4 mb-6 text-red-400 text-sm"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          {error}
        </motion.div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Name */}
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Full Name</label>
          <div className="relative">
            <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jane Smith"
              className="input-field pl-10"
            />
          </div>
        </div>

        {/* Email */}
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Email</label>
          <div className="relative">
            <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="input-field pl-10"
            />
          </div>
        </div>

        {/* Password */}
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Password</label>
          <div className="relative">
            <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 8 characters"
              className="input-field pl-10"
            />
          </div>
        </div>

        {/* Language */}
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Preferred Language</label>
          <div className="relative">
            <Globe2 size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="input-field pl-10 appearance-none cursor-pointer"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.flag} {lang.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Creating account…
            </>
          ) : (
            'Create Account'
          )}
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="mx-3 text-[11px] uppercase tracking-wider text-slate-500">or</span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <GoogleSignInButton mode="personal" onError={setError} />
      </form>

      <p className="text-center text-sm text-slate-400 mt-6">
        Already have an account?{' '}
        <Link href="/login" className="text-amber-400 hover:text-amber-300 font-semibold transition-colors">
          Sign in
        </Link>
      </p>
    </motion.div>
  );
}
