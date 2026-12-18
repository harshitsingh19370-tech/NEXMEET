'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  User, Globe2, Shield, CheckCircle2, Save, Video
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { usersApi } from '@/lib/api';
import { SUPPORTED_LANGUAGES } from '@/types';
import { Button, Input, Select, Label, Card, CardHeader, CardContent, Badge, showToast } from '@/components/ui';

export default function SettingsPage() {
  const { user, setUser } = useAuthStore();
  const [name, setName] = useState(user?.name || '');
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferred_language || 'en');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    usersApi.me()
      .then(({ data }) => {
        setUser(data);
        setName(data.name || '');
        setPreferredLanguage(data.preferred_language || 'en');
      })
      .catch(() => {});
  }, [setUser]);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setPreferredLanguage(user.preferred_language || 'en');
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await usersApi.update({
        name: name.trim(),
        preferred_language: preferredLanguage,
      });
      setUser(data);
      showToast({ type: 'success', message: 'Preferences saved successfully!' });
    } catch (err: any) {
      showToast({ type: 'error', message: err?.response?.data?.detail || 'Failed to save preferences' });
    } finally {
      setSaving(false);
    }
  };

  const platforms = [
    { name: 'Google Meet', detail: 'Live meeting bot & transcript capture', connected: true },
    { name: 'Zoom', detail: 'Cloud meeting participant integration', connected: true },
    { name: 'Microsoft Teams', detail: 'Cloud meeting participant integration', connected: true },
    { name: 'Live Translation & Captions', detail: 'Multilingual captions & voice playback', connected: true },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings & Preferences</h1>
        <p className="text-slate-400 text-sm mt-1">
          Manage your profile, preferred caption language, connected meeting platforms, and account privacy.
        </p>
      </div>

      {/* Profile & Language Settings */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Card>
          <CardHeader className="border-b border-white/5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary-500/20 flex items-center justify-center">
                <User className="w-4 h-4 text-primary-400" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Profile & Language</h2>
                <p className="text-xs text-slate-400">Your preferred language is used for live translated captions and voice</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-6">
            <form onSubmit={handleSave} className="space-y-5">
              <div>
                <Label htmlFor="name">Full Name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  required
                />
              </div>

              <div>
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  value={user?.email || ''}
                  disabled
                  className="opacity-60 cursor-not-allowed"
                />
              </div>

              <div>
                <Label htmlFor="language" className="flex items-center gap-1.5">
                  <Globe2 className="w-3.5 h-3.5 text-primary-400" />
                  Preferred Caption Language
                </Label>
                <Select
                  id="language"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.flag} {lang.name} ({lang.code.toUpperCase()})
                    </option>
                  ))}
                </Select>
                <p className="text-xs text-slate-500 mt-1.5">
                  Original source text is always preserved alongside your translated captions.
                </p>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" loading={saving}>
                  <Save className="w-4 h-4" />
                  Save Changes
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </motion.div>

      {/* Connected Meeting Platforms */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
        <Card>
          <CardHeader className="border-b border-white/5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center">
                <Video className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Connected Meeting Platforms</h2>
                <p className="text-xs text-slate-400">
                  Meeting providers and live translation capabilities available on your account
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="divide-y divide-white/5">
              {platforms.map((p) => (
                <div key={p.name} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-200">{p.name}</div>
                    <div className="text-xs text-slate-500">{p.detail}</div>
                  </div>
                  <Badge variant="success">
                    <CheckCircle2 className="w-3 h-3" /> Ready
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Personal Account Security, Privacy & Consent Policy */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.14 }}>
        <Card>
          <CardHeader className="border-b border-white/5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 flex items-center justify-center">
                <Shield className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Account Security, Privacy &amp; Consent</h2>
                <p className="text-xs text-slate-400">Your personal meeting data protection settings</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-5 text-sm text-slate-300 space-y-2">
            <p>• Explicit host &amp; participant consent is required before any audio processing or agent join begins.</p>
            <p>• Your transcripts, recordings, and chat history are private to your authorized account.</p>
            <p>• Default transcript retention policy: <strong>90 days</strong>.</p>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
