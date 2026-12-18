'use client';
import { motion } from 'framer-motion';
import { useMeetingStore } from '@/store/meetingStore';
import { Button, Avatar, Badge } from '@/components/ui';
import { Clock, Users, FileText, CheckCircle2, ChevronRight, X, MessageSquare } from 'lucide-react';

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function CatchUpPanel({ onClose, onAskAI }: { onClose: () => void; onAskAI?: () => void }) {
  const { catchUpSummary } = useMeetingStore();

  if (!catchUpSummary) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.95, opacity: 0, y: 20 }}
        className="bg-surface border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl"
      >
        {/* Header */}
        <div className="sticky top-0 bg-surface border-b border-white/5 px-6 py-4 flex items-center justify-between rounded-t-2xl">
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <div className="w-2 h-2 rounded-full bg-primary-500 animate-pulse" />
              <span className="text-xs font-medium text-primary-400 uppercase tracking-wide">Smart Catch-Up</span>
            </div>
            <h2 className="text-xl font-bold text-slate-100">
              You were away for {formatDuration(catchUpSummary.missed_duration_seconds)}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {catchUpSummary.to_sequence - catchUpSummary.from_sequence + 1} transcript segments captured by cloud agent
            </p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-xl transition-colors">
            <X className="w-5 h-5 text-slate-400" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Quick Summary */}
          <div className="bg-primary-500/5 border border-primary-500/20 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4 text-primary-400" />
              <span className="text-sm font-semibold text-primary-300">Quick Summary</span>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">{catchUpSummary.summary}</p>
          </div>

          {/* Topics */}
          {catchUpSummary.topics.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-300 mb-2 flex items-center gap-2">
                <ChevronRight className="w-4 h-4 text-slate-500" /> Topics Discussed
              </h3>
              <div className="flex flex-wrap gap-2">
                {catchUpSummary.topics.map((topic, i) => (
                  <Badge key={i} variant="default">{topic}</Badge>
                ))}
              </div>
            </div>
          )}

          {/* Speaker Timeline */}
          {catchUpSummary.speaker_timeline.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-500" /> Speaker Timeline
              </h3>
              <div className="space-y-2">
                {catchUpSummary.speaker_timeline.map((entry, i) => (
                  <div key={i} className="flex gap-3 p-3 bg-surface-light rounded-xl border border-white/5">
                    <Avatar name={entry.speaker} size="sm" className="mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium text-slate-200">{entry.speaker}</span>
                        <span className="text-xs text-slate-600 font-mono">
                          {entry.from_time?.slice(11, 19)} – {entry.to_time?.slice(11, 19)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-400 leading-relaxed">{entry.summary}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Decisions */}
          {catchUpSummary.decisions.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-300 mb-2 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-success" /> Decisions Made
              </h3>
              <ul className="space-y-1.5">
                {catchUpSummary.decisions.map((d: any, i) => (
                  <li key={i} className="flex gap-2 text-sm text-slate-300">
                    <span className="text-success mt-0.5">✓</span>
                    <span>{typeof d === 'string' ? d : d.decision}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Action Items */}
          {catchUpSummary.action_items.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-300 mb-2 flex items-center gap-2">
                <Clock className="w-4 h-4 text-warning" /> Action Items Assigned
              </h3>
              <div className="space-y-2">
                {catchUpSummary.action_items.map((item: any, i) => (
                  <div key={i} className="flex gap-3 p-3 bg-surface-light rounded-xl border border-white/5">
                    <div className="w-1.5 h-1.5 rounded-full bg-warning mt-1.5 flex-shrink-0" />
                    <div>
                      <p className="text-sm text-slate-200">{item.title}</p>
                      {item.owner && (
                        <p className="text-xs text-slate-500 mt-0.5">Owner: {item.owner}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-2 border-t border-white/5">
            {onAskAI && (
              <Button variant="outline" onClick={onAskAI} className="flex-1">
                <MessageSquare className="w-4 h-4" />
                Ask AI about what I missed
              </Button>
            )}
            <Button onClick={onClose} className="flex-1">
              Resume Live Meeting
            </Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
