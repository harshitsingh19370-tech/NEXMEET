'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Download,
  Loader2,
  AlertTriangle,
  Bot,
  Send,
  FileText,
  Clock,
} from 'lucide-react';
import { meetingsApi, recordingsApi } from '@/lib/api';
import { MeetingRecording, SyncedTranscriptSegment } from '@/types';

function formatOffset(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const SPEEDS = [0.5, 1, 1.25, 1.5, 2];

export default function RecordingPlayerPage() {
  const params = useParams<{ id: string }>();
  const recordingId = params.id;

  const [recording, setRecording] = useState<MeetingRecording | null>(null);
  const [segments, setSegments] = useState<SyncedTranscriptSegment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [videoError, setVideoError] = useState<string | null>(null);

  // AI Copilot tab
  const [rightTab, setRightTab] = useState<'transcript' | 'ai'>('transcript');
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessages, setAiMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string; sources?: any[] }>>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const activeSegRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      try {
        const { data } = await recordingsApi.get(recordingId);
        if (!mounted) return;
        setRecording(data.recording);
        setSegments(data.segments || []);
      } catch (err: any) {
        if (mounted) setError(err?.response?.data?.detail || 'Recording not found or access denied.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => { mounted = false; };
  }, [recordingId]);

  // Active transcript segment matching current video playback time
  const activeSegmentId = (() => {
    let active: SyncedTranscriptSegment | null = null;
    for (const seg of segments) {
      if (seg.offset_seconds <= currentTime + 0.5) {
        active = seg;
      } else {
        break;
      }
    }
    return active?.id ?? null;
  })();

  useEffect(() => {
    activeSegRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeSegmentId]);

  function seekTo(seconds: number) {
    if (!videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, seconds);
    videoRef.current.play().catch(() => {});
  }

  function changeSpeed(speed: number) {
    setPlaybackRate(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  }

  async function handleDownload() {
    if (!recording) return;
    const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
    const res = await fetch(`${base}/api/recordings/${recording.id}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(recording.meeting_title || 'nexmeet-recording').replace(/\s+/g, '-')}.mp4`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleAskAI(qText?: string) {
    const q = (qText ?? aiQuestion).trim();
    if (!q || !recording || aiLoading) return;
    if (!qText) setAiQuestion('');
    setAiMessages((prev) => [...prev, { role: 'user', content: q }]);
    setAiLoading(true);
    try {
      const { data } = await meetingsApi.chat(recording.meeting_id, q);
      setAiMessages((prev) => [
        ...prev,
        { role: 'assistant', content: data.answer, sources: data.source_segments || [] },
      ]);
    } catch {
      setAiMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Failed to analyze recording transcript.' },
      ]);
    } finally {
      setAiLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="py-20 flex items-center justify-center gap-2 text-amber-400 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading recording &amp; synchronized transcript…
      </div>
    );
  }

  if (error || !recording) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-3">
        <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
        <p className="text-sm text-slate-300">{error || 'Recording unavailable'}</p>
        <Link href="/recordings" className="inline-block text-xs text-amber-400 hover:underline">
          ← Back to My Meeting Recordings
        </Link>
      </div>
    );
  }

  const baseApi = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
  const streamSrc = recording.playback_url ? `${baseApi}${recording.playback_url}` : null;

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/recordings"
            className="p-2 rounded-lg bg-[#1C1810] border border-amber-500/20 text-amber-300 hover:bg-amber-500/10"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-white">{recording.meeting_title || 'Meeting Recording'}</h1>
            <p className="text-xs text-slate-400">
              Status: <span className="text-amber-300 uppercase font-mono">{recording.status}</span> · Format: {recording.format.toUpperCase()}
            </p>
          </div>
        </div>

        {recording.has_file && (
          <button
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Download MP4
          </button>
        )}
      </div>

      {/* Split-Screen: LEFT Video Player — RIGHT Synchronized Transcript / AI */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-5 items-start">
        {/* LEFT: Video Player */}
        <div className="rounded-2xl bg-[#0D0B08] border border-amber-500/25 overflow-hidden shadow-[0_0_30px_rgba(212,175,55,0.08)]">
          {streamSrc && recording.status === 'completed' ? (
            <div className="space-y-3 p-3">
              <video
                ref={videoRef}
                src={streamSrc}
                controls
                playsInline
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onError={() => setVideoError('Unable to stream MP4 video file.')}
                className="w-full rounded-xl bg-black aspect-video"
              />
              {videoError && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg p-2">
                  {videoError}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                <div className="flex items-center gap-1.5 text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Current: {formatOffset(Math.floor(currentTime))}</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-400 mr-1">Speed:</span>
                  {SPEEDS.map((sp) => (
                    <button
                      key={sp}
                      onClick={() => changeSpeed(sp)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                        playbackRate === sp
                          ? 'bg-amber-500 text-black'
                          : 'bg-[#1C1810] text-slate-300 hover:text-amber-300'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="aspect-video flex flex-col items-center justify-center p-8 text-center space-y-2 bg-black/70">
              <AlertTriangle className="w-8 h-8 text-amber-400" />
              <p className="text-sm font-medium text-white">
                {recording.status === 'processing'
                  ? 'Recording is processing on Recall.ai…'
                  : recording.status === 'recording'
                    ? 'Recording is currently in progress…'
                    : 'Video file is not available for playback'}
              </p>
              {recording.error_message && (
                <p className="text-xs text-slate-400 max-w-md">{recording.error_message}</p>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: Synchronized Transcript & AI Copilot */}
        <div className="rounded-2xl bg-[#110F0A]/90 border border-amber-500/20 flex flex-col h-[560px] overflow-hidden">
          <div className="flex border-b border-amber-500/15">
            <button
              onClick={() => setRightTab('transcript')}
              className={`flex-1 py-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                rightTab === 'transcript'
                  ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-500/5'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Synchronized Transcript ({segments.length})
            </button>
            <button
              onClick={() => setRightTab('ai')}
              className={`flex-1 py-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                rightTab === 'ai'
                  ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-500/5'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              Ask Recording AI
            </button>
          </div>

          {rightTab === 'transcript' ? (
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {segments.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-12">No transcript segments recorded.</p>
              ) : (
                segments.map((seg) => {
                  const isActive = seg.id === activeSegmentId;
                  return (
                    <button
                      key={seg.id}
                      ref={isActive ? activeSegRef : null}
                      onClick={() => seekTo(seg.offset_seconds)}
                      className={`w-full text-left p-3 rounded-xl border transition-all ${
                        isActive
                          ? 'bg-amber-500/15 border-amber-400/60'
                          : 'bg-[#18150E]/70 border-white/5 hover:border-amber-500/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-semibold text-amber-300">{seg.speaker_name}</span>
                        <span className="text-[10px] font-mono text-amber-400/90 bg-amber-500/10 px-1.5 py-0.5 rounded">
                          {formatOffset(seg.offset_seconds)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">{seg.source_text}</p>
                      {seg.translated_text && seg.target_language && seg.target_language !== seg.source_language && (
                        <p className="text-[11px] text-amber-200/80 italic mt-1">
                          [{seg.target_language.toUpperCase()}] {seg.translated_text}
                        </p>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-2.5 border-b border-white/5 flex flex-wrap gap-1.5">
                {[
                  'Summarize the recording',
                  'What decisions were made?',
                  'What tasks were assigned to me?',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => handleAskAI(prompt)}
                    className="text-[10px] px-2 py-1 rounded-md bg-[#1C1810] border border-amber-500/20 text-amber-200 hover:bg-amber-500/15"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {aiMessages.map((m, i) => (
                  <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[90%] px-3 py-2 rounded-xl text-xs whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-amber-500 text-black font-medium'
                          : 'bg-[#1C1810] text-slate-200 border border-amber-500/20'
                      }`}
                    >
                      {m.content}
                    </div>
                    {m.sources && m.sources.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {m.sources.slice(0, 3).map((src: any, idx: number) => {
                          const matched = segments.find((s) => s.id === src.id || s.sequence_no === src.sequence_no);
                          if (!matched) return null;
                          return (
                            <button
                              key={idx}
                              onClick={() => seekTo(matched.offset_seconds)}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-300 hover:bg-amber-500/20"
                            >
                              Jump to {matched.speaker_name} @ {formatOffset(matched.offset_seconds)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
                {aiLoading && (
                  <div className="flex items-center gap-1.5 text-xs text-amber-300">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Analyzing recording…
                  </div>
                )}
              </div>
              <div className="p-2.5 border-t border-amber-500/15 flex items-center gap-2">
                <input
                  type="text"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleAskAI(); }}
                  placeholder="Ask about this recording or a timestamp..."
                  className="flex-1 px-3 py-2 rounded-xl bg-[#1C1810] border border-amber-500/20 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  onClick={() => handleAskAI()}
                  disabled={!aiQuestion.trim() || aiLoading}
                  className="p-2 rounded-xl bg-amber-500 text-black hover:bg-amber-400 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
