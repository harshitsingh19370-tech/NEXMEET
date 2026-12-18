'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Copy, Download, CheckCircle2, Clock, FileText, Loader2, Users } from 'lucide-react';
import { meetingsApi } from '@/lib/api';
import { Meeting, TranscriptSegment, PROVIDER_DISPLAY } from '@/types';
import { Button, Badge, showToast } from '@/components/ui';

export default function FinalTranscriptPage() {
  const params = useParams<{ id: string }>();
  const meetingId = params.id;
  const router = useRouter();

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const [mRes, tRes] = await Promise.all([
          meetingsApi.get(meetingId),
          meetingsApi.transcript(meetingId),
        ]);
        setMeeting(mRes.data);
        setSegments(tRes.data || []);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [meetingId]);

  const buildPlainTranscript = () => {
    const header = [
      `NAXMEET Final Transcript — ${meeting?.title || 'Untitled Meeting'}`,
      `Meeting URL: ${meeting?.meeting_url || ''}`,
      `Lifecycle State: ${meeting?.lifecycle_state || meeting?.status || 'COMPLETED'}`,
      '',
    ];
    const body = segments.map((s) => {
      const ts = s.start_time ? new Date(s.start_time.endsWith('Z') ? s.start_time : s.start_time + 'Z').toLocaleTimeString() : '';
      return `[${ts}] ${s.speaker_name || 'Unknown speaker'}: ${s.source_text}`;
    });
    return [...header, ...body].join('\n');
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(buildPlainTranscript());
    setCopied(true);
    showToast({ type: 'success', message: 'Transcript copied to clipboard!' });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = async () => {
    try {
      const res = await meetingsApi.exportTranscript(meetingId, 'txt');
      const blob = new Blob([res.data], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexmeet-transcript-${meetingId}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast({
        type: 'error',
        message: err?.response?.data?.detail || 'Transcript export failed or finalization is still in progress.',
      });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
      </div>
    );
  }

  const provider = PROVIDER_DISPLAY[meeting?.provider || 'mock'] || { name: meeting?.provider, color: '#D4AF37', icon: '📹' };

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          onClick={() => router.push('/dashboard')}
          className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </button>
        <Link
          href={`/meetings/${meetingId}`}
          className="text-xs text-amber-400 hover:text-amber-300"
        >
          Open Workspace
        </Link>
      </div>

      {/* Header */}
      <div className="bg-[#110F0A] border border-amber-500/20 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="default">{provider.icon} {provider.name}</Badge>
              <Badge variant={meeting?.lifecycle_state === 'FAILED' ? 'danger' : 'success'}>
                <CheckCircle2 className="w-3 h-3" /> {meeting?.lifecycle_state || 'COMPLETED'}
              </Badge>
            </div>
            <h1 className="text-2xl font-bold text-white mt-2">{meeting?.title || 'Meeting Transcript'}</h1>
            <p className="text-xs text-slate-400 font-mono">{meeting?.meeting_url}</p>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleCopy} disabled={segments.length === 0}>
              <Copy className="w-4 h-4" /> {copied ? 'Copied' : 'Copy Transcript'}
            </Button>
            <Button size="sm" onClick={handleDownload} disabled={segments.length === 0}>
              <Download className="w-4 h-4" /> Download .TXT
            </Button>
          </div>
        </div>

        {meeting?.failure_reason && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
            <strong>Failure Reason:</strong> {meeting.failure_reason}
          </div>
        )}

        <div className="flex items-center gap-6 text-xs text-slate-400 pt-2 border-t border-white/5">
          <span className="flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-amber-400" /> {segments.length} Final Segments
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-amber-400" />
            {new Set(segments.map((s) => s.speaker_name || 'Unknown speaker')).size} Speaker(s)
          </span>
          {meeting?.end_time && (
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" /> Ended {new Date(meeting.end_time + 'Z').toLocaleString()}
            </span>
          )}
        </div>
      </div>

      {/* Chronological Speaker-Wise Transcript */}
      <div className="bg-[#110F0A] border border-amber-500/15 rounded-2xl p-6 space-y-4">
        <h2 className="text-sm font-semibold text-amber-300 uppercase tracking-wider">Chronological Transcript</h2>

        {segments.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-sm">
            No transcript segments were captured for this session.
          </div>
        ) : (
          <div className="space-y-4">
            {segments.map((seg) => {
              const ts = seg.start_time
                ? new Date(seg.start_time.endsWith('Z') ? seg.start_time : seg.start_time + 'Z').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                : '';
              return (
                <div key={seg.id} className="p-3.5 rounded-xl bg-[#1C1810] border border-amber-500/10 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-amber-300">{seg.speaker_name || 'Unknown speaker'}</span>
                    <div className="flex items-center gap-2 text-slate-500 font-mono">
                      {seg.language_detected && <span>{seg.language_detected.toUpperCase()}</span>}
                      <span>#{seg.sequence_no}</span>
                      <span>{ts}</span>
                    </div>
                  </div>
                  <p className="text-sm text-slate-100 leading-relaxed">{seg.source_text}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
