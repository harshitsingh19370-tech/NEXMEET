'use client';

import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Globe, Subtitles, Loader2, AlertTriangle, Radio } from 'lucide-react';
import { meetingsApi } from '@/lib/api';
import { useMeetingStore } from '@/store/meetingStore';
import { AudioMode, ELEVENLABS_AUDIO_SUPPORTED_CODES, SUPPORTED_LANGUAGES } from '@/types';

const AUDIO_MODES: { value: AudioMode; label: string }[] = [
  { value: 'translated_captions', label: 'Translated Audio + Captions' },
  { value: 'translated', label: 'Translated Audio Only' },
  { value: 'original_captions', label: 'Original + Captions' },
  { value: 'original', label: 'Original Audio Only' },
];

export function LanguageBridgePanel({
  meetingId,
  sendMessage,
}: {
  meetingId: string;
  sendMessage: (data: object) => void;
}) {
  const {
    participantPref,
    setParticipantPref,
    setSelectedLanguage,
    audioQueue,
    shiftAudioQueue,
    markSegmentPlayed,
    lastLatencyMs,
    bridgeStatus,
    bridgeError,
    setBridgeStatus,
    isAudioPlaying,
    setIsAudioPlaying,
    audioVolume,
    setAudioVolume,
    segments,
  } = useMeetingStore();

  const [saving, setSaving] = useState(false);
  const [retranslating, setRetranslating] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const isFetchingRef = useRef(false);

  const audioLang = participantPref?.audio_language || 'en';
  const captionLang = participantPref?.caption_language || 'en';
  const audioMode = participantPref?.audio_mode || 'translated_captions';
  const isMuted = participantPref?.is_muted ?? false;
  const captionsVisible = participantPref?.captions_visible ?? true;
  const originalAudioEnabled = participantPref?.original_audio_enabled ?? false;
  const translatedAudioEnabled = participantPref?.translated_audio_enabled ?? true;

  const audioLangMeta = SUPPORTED_LANGUAGES.find((l) => l.code === audioLang) || SUPPORTED_LANGUAGES[0];

  async function updatePref(patch: Record<string, any>) {
    setSaving(true);
    try {
      const { data } = await meetingsApi.updatePreferences(meetingId, patch);
      setParticipantPref(data);
      if (data.caption_language) setSelectedLanguage(data.caption_language);
      if (patch.caption_language && segments.length > 0) {
        setRetranslating(true);
        try {
          await meetingsApi.retranslate(meetingId, patch.caption_language);
        } catch (reErr: any) {
          setBridgeStatus('error', reErr?.response?.data?.detail || 'Retranslation failed.');
        } finally {
          setRetranslating(false);
        }
      }
    } catch (e) {
      console.error('Failed to update participant preference', e);
    } finally {
      setSaving(false);
    }
  }

  function unlockBrowserAudio() {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') ctx.resume();
      }
      setAutoplayBlocked(false);
    } catch {}
  }

  // Stop active playback immediately if muted or translated audio disabled
  useEffect(() => {
    if ((isMuted || !translatedAudioEnabled || audioMode === 'original' || audioMode === 'original_captions') && activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
      setIsAudioPlaying(false);
    }
  }, [isMuted, translatedAudioEnabled, audioMode, setIsAudioPlaying]);

  // Update volume live
  useEffect(() => {
    if (activeAudioRef.current) {
      activeAudioRef.current.volume = isMuted ? 0 : audioVolume;
    }
  }, [audioVolume, isMuted]);

  // Queued non-overlapping audio playback loop
  useEffect(() => {
    if (isAudioPlaying || isFetchingRef.current || audioQueue.length === 0) return;
    if (isMuted || !translatedAudioEnabled || audioMode === 'original' || audioMode === 'original_captions') {
      shiftAudioQueue();
      return;
    }

    const nextItem = audioQueue[0];
    isFetchingRef.current = true;

    (async () => {
      try {
        const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').trim().replace(/\/+$/, '');
        const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
        const res = await fetch(`${base}${nextItem.audio_url}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
          throw new Error(`Audio fetch failed (${res.status})`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        activeObjectUrlRef.current = url;

        const audio = new Audio(url);
        audio.volume = isMuted ? 0 : audioVolume;
        activeAudioRef.current = audio;
        setIsAudioPlaying(true);

        sendMessage({
          type: 'audio_playback_started',
          segment_id: nextItem.segment_id,
          target_language: nextItem.target_language,
        });

        audio.onended = () => {
          markSegmentPlayed(nextItem.segment_id);
          sendMessage({
            type: 'audio_playback_completed',
            segment_id: nextItem.segment_id,
            target_language: nextItem.target_language,
          });
          if (activeObjectUrlRef.current) {
            URL.revokeObjectURL(activeObjectUrlRef.current);
            activeObjectUrlRef.current = null;
          }
          activeAudioRef.current = null;
          setIsAudioPlaying(false);
          shiftAudioQueue();
        };

        audio.onerror = () => {
          if (activeObjectUrlRef.current) {
            URL.revokeObjectURL(activeObjectUrlRef.current);
            activeObjectUrlRef.current = null;
          }
          activeAudioRef.current = null;
          setIsAudioPlaying(false);
          shiftAudioQueue();
        };

        await audio.play();
        setAutoplayBlocked(false);
      } catch (err: any) {
        console.warn('Language Bridge audio playback skipped:', err);
        if (err?.name === 'NotAllowedError') {
          setAutoplayBlocked(true);
        }
        setIsAudioPlaying(false);
        shiftAudioQueue();
      } finally {
        isFetchingRef.current = false;
      }
    })();
  }, [
    audioQueue,
    isAudioPlaying,
    isMuted,
    translatedAudioEnabled,
    audioMode,
    audioVolume,
    markSegmentPlayed,
    shiftAudioQueue,
    setIsAudioPlaying,
    sendMessage,
  ]);

  return (
    <div className="p-3 rounded-xl bg-[#110F0A]/90 border border-amber-500/25 shadow-[0_0_24px_rgba(212,175,55,0.08)] space-y-3 backdrop-blur-md">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
            NEXMEET Universal Language Bridge
          </div>
          <h3 className="text-xs font-semibold text-white mt-0.5">Choose Your Meeting Language</h3>
          <p className="text-[10px] text-slate-400">Speak Naturally. Understand Globally.</p>
        </div>
        {saving && <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0 mt-1" />}
      </div>

      {/* Listening in indicator + latency */}
      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#1C1810] border border-amber-500/20 text-[11px]">
        <div className="flex items-center gap-1.5 text-amber-200 font-medium">
          <Radio className={`w-3.5 h-3.5 ${isAudioPlaying ? 'text-emerald-400 animate-pulse' : 'text-amber-400'}`} />
          <span>
            {isMuted
              ? 'Translated audio muted'
              : translatedAudioEnabled
                ? `Listening in ${audioLangMeta.name}`
                : 'Original audio mode'}
          </span>
        </div>
        {lastLatencyMs !== null && (
          <span className="text-[10px] font-mono text-amber-400/90" title="Measured translation + TTS latency">
            {lastLatencyMs}ms
          </span>
        )}
      </div>

      {/* Audio Mode Selector */}
      <div>
        <label className="block text-[10px] text-slate-400 uppercase tracking-wider mb-1">Audio &amp; Caption Mode</label>
        <select
          value={audioMode}
          onChange={(e) => {
            const mode = e.target.value as AudioMode;
            updatePref({
              audio_mode: mode,
              original_audio_enabled: mode === 'original' || mode === 'original_captions',
              translated_audio_enabled: mode === 'translated' || mode === 'translated_captions',
              captions_visible: mode === 'original_captions' || mode === 'translated_captions',
            });
          }}
          className="w-full px-2.5 py-1.5 rounded-lg bg-[#1C1810] border border-amber-500/25 text-xs text-white focus:outline-none focus:border-amber-400"
        >
          {AUDIO_MODES.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
      </div>

      {/* Preferred Audio Language (ElevenLabs eleven_multilingual_v2) */}
      <div>
        <label className="block text-[10px] text-slate-400 uppercase tracking-wider mb-1">
          <Volume2 className="inline w-3 h-3 mr-1 text-amber-400" />
          Preferred Audio Language
        </label>
        <select
          value={audioLang}
          onChange={(e) => updatePref({ audio_language: e.target.value })}
          className="w-full px-2.5 py-1.5 rounded-lg bg-[#1C1810] border border-amber-500/25 text-xs text-white focus:outline-none focus:border-amber-400"
        >
          {SUPPORTED_LANGUAGES.map((l) => {
            const audioOk = l.audioSupported ?? ELEVENLABS_AUDIO_SUPPORTED_CODES.has(l.code);
            return (
              <option key={l.code} value={l.code} disabled={!audioOk}>
                {l.flag} {l.name}{l.native && l.native !== l.name ? ` (${l.native})` : ''}{audioOk ? '' : ' — Captions Only'}
              </option>
            );
          })}
        </select>
      </div>

      {/* Preferred Caption Language */}
      <div>
        <label className="block text-[10px] text-slate-400 uppercase tracking-wider mb-1">
          <Globe className="inline w-3 h-3 mr-1 text-amber-400" />
          Preferred Caption Language
        </label>
        <select
          value={captionLang}
          onChange={(e) => updatePref({ caption_language: e.target.value })}
          className="w-full px-2.5 py-1.5 rounded-lg bg-[#1C1810] border border-amber-500/25 text-xs text-white focus:outline-none focus:border-amber-400"
        >
          {SUPPORTED_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.flag} {l.name}{l.native && l.native !== l.name ? ` (${l.native})` : ''}
            </option>
          ))}
        </select>
      </div>

      {/* Toggles & Volume */}
      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
        <button
          onClick={() => updatePref({ original_audio_enabled: !originalAudioEnabled })}
          className={`px-2 py-1.5 rounded-lg border text-left transition-colors ${
            originalAudioEnabled
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : 'bg-[#1C1810] border-amber-500/15 text-slate-400'
          }`}
        >
          Original Audio: {originalAudioEnabled ? 'On' : 'Off'}
        </button>
        <button
          onClick={() => updatePref({ translated_audio_enabled: !translatedAudioEnabled })}
          className={`px-2 py-1.5 rounded-lg border text-left transition-colors ${
            translatedAudioEnabled
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : 'bg-[#1C1810] border-amber-500/15 text-slate-400'
          }`}
        >
          Translated: {translatedAudioEnabled ? 'On' : 'Off'}
        </button>
        <button
          onClick={() => updatePref({ is_muted: !isMuted })}
          className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 transition-colors ${
            isMuted
              ? 'bg-red-500/15 border-red-500/30 text-red-300'
              : 'bg-[#1C1810] border-amber-500/15 text-slate-300'
          }`}
        >
          {isMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3 text-amber-400" />}
          <span>{isMuted ? 'Muted' : 'Audio Active'}</span>
        </button>
        <button
          onClick={() => updatePref({ captions_visible: !captionsVisible })}
          className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 transition-colors ${
            captionsVisible
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : 'bg-[#1C1810] border-amber-500/15 text-slate-400'
          }`}
        >
          <Subtitles className="w-3 h-3" />
          <span>Captions: {captionsVisible ? 'On' : 'Off'}</span>
        </button>
      </div>

      {/* Volume slider */}
      <div className="flex items-center gap-2">
        <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={isMuted ? 0 : audioVolume}
          onChange={(e) => { unlockBrowserAudio(); setAudioVolume(parseFloat(e.target.value)); }}
          className="w-full accent-amber-500 h-1.5 cursor-pointer"
          aria-label="Translated audio volume"
        />
      </div>

      {autoplayBlocked && (
        <button
          onClick={unlockBrowserAudio}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500 text-black font-semibold text-[11px] hover:bg-amber-400 transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5" />
          <span>Click to Enable Browser Audio</span>
        </button>
      )}

      {/* Status / Error / Retranslate */}
      {bridgeStatus === 'translating' && (
        <div className="flex items-center gap-1.5 text-[11px] text-amber-300">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Processing live translation…</span>
        </div>
      )}
      {bridgeError && (
        <div
          className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200/90 flex items-start gap-1.5"
          title={bridgeError}
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
          <span className="line-clamp-3">{bridgeError}</span>
        </div>
      )}
      {segments.length > 0 && (
        <button
          onClick={async () => {
            setRetranslating(true);
            try {
              await meetingsApi.retranslate(meetingId, captionLang);
            } catch (reErr: any) {
              setBridgeStatus('error', reErr?.response?.data?.detail || 'Retranslation failed.');
            } finally {
              setRetranslating(false);
            }
          }}
          disabled={retranslating}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1C1810] hover:bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 transition-colors disabled:opacity-50"
        >
          {retranslating && <Loader2 className="w-3 h-3 animate-spin" />}
          <span>{retranslating ? 'Retranslating…' : 'Retranslate transcript'}</span>
        </button>
      )}
    </div>
  );
}
