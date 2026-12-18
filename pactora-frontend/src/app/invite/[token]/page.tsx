'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Building2, CheckCircle2, Users, AlertTriangle, Loader2 } from 'lucide-react';
import { invitationsApi } from '@/lib/api';

export default function AcceptInvitationPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params?.token || '';

  const [preview, setPreview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  const isAuthenticated = typeof window !== 'undefined' && Boolean(localStorage.getItem('access_token'));

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    invitationsApi
      .preview(token)
      .then((res) => setPreview(res.data))
      .catch((err) => setError(err?.response?.data?.detail || 'Invalid or expired invitation link.'))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleAccept() {
    setAccepting(true);
    setError(null);
    try {
      const { data } = await invitationsApi.accept(token);
      if (typeof window !== 'undefined' && data?.workspace_id) {
        localStorage.setItem('nexmeet_active_workspace_id', data.workspace_id);
      }
      router.push('/dashboard');
    } catch (err: any) {
      if (err?.response?.status === 409 && preview?.workspace_id) {
        localStorage.setItem('nexmeet_active_workspace_id', preview.workspace_id);
        router.push('/dashboard');
        return;
      }
      setError(err?.response?.data?.detail || 'Could not accept invitation.');
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#080705] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#12100C] border border-amber-500/25 p-7 space-y-6 shadow-2xl">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
            Validating invitation...
          </div>
        ) : error ? (
          <div className="text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-300 mx-auto">
              <AlertTriangle size={22} />
            </div>
            <h1 className="text-xl font-bold">Invitation Unavailable</h1>
            <p className="text-sm text-slate-400">{error}</p>
            <Link
              href="/dashboard"
              className="inline-block px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold"
            >
              Return to NEXMEET
            </Link>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300">
                <Building2 size={22} />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Workspace Invitation</p>
                <h1 className="text-xl font-bold text-white">{preview?.workspace_name}</h1>
              </div>
            </div>

            {preview?.workspace_description && (
              <p className="text-sm text-slate-300">{preview.workspace_description}</p>
            )}

            <div className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-2 text-xs text-slate-300">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Users size={13} /> Current Members
                </span>
                <span className="font-semibold">{preview?.member_count}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Assigned Role</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold">
                  {preview?.assigned_role}
                </span>
              </div>
            </div>

            {isAuthenticated ? (
              <button
                type="button"
                disabled={accepting}
                onClick={handleAccept}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 text-black font-bold text-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 size={16} />
                {accepting ? 'Joining Workspace...' : 'Accept Invitation & Join'}
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-400 text-center">
                  Sign in or create a NEXMEET account to accept this invitation.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <Link
                    href={`/login?next=/invite/${token}`}
                    className="px-4 py-2.5 rounded-xl bg-amber-500 text-black font-semibold text-xs text-center"
                  >
                    Sign In
                  </Link>
                  <Link
                    href={`/register?next=/invite/${token}`}
                    className="px-4 py-2.5 rounded-xl bg-white/10 text-white font-semibold text-xs text-center"
                  >
                    Register
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
