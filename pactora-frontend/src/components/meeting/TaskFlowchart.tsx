'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckSquare,
  Square,
  ArrowDown,
  ArrowRight,
  Calendar,
  User as UserIcon,
  Video,
  StickyNote,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  LayoutList,
  Columns,
} from 'lucide-react';
import { tasksApi } from '@/lib/api';

export interface FlowchartTask {
  id: string;
  meeting_id: string;
  meeting_title: string;
  title: string;
  description?: string;
  owner?: string;
  assigned_by?: string;
  due_date?: string | null;
  priority: string;
  status: 'open' | 'in_progress' | 'completed';
  completed_at?: string | null;
  is_overdue?: boolean;
  personal_note?: string;
  note_updated_at?: string | null;
}

export interface FlowchartSummary {
  total: number;
  completed: number;
  pending: number;
  in_progress: number;
  overdue: number;
  completion_percentage: number;
}

interface TaskFlowchartProps {
  initialSummary?: FlowchartSummary;
  initialTasks: FlowchartTask[];
  initialFilter?: string;
}

export function TaskFlowchart({ initialSummary, initialTasks }: TaskFlowchartProps) {
  const [tasks, setTasks] = useState<FlowchartTask[]>(initialTasks || []);
  const [layoutMode, setLayoutMode] = useState<'vertical' | 'horizontal'>('vertical');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const noteTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    setTasks(initialTasks || []);
  }, [initialTasks]);

  const summary: FlowchartSummary = useMemo(() => {
    if (!tasks.length && initialSummary && initialTasks.length === 0) {
      return initialSummary;
    }
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'completed').length;
    const in_progress = tasks.filter((t) => t.status === 'in_progress').length;
    const pending = tasks.filter((t) => t.status === 'open').length;
    const overdue = tasks.filter((t) => t.is_overdue && t.status !== 'completed').length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pending, in_progress, overdue, completion_percentage: pct };
  }, [tasks, initialSummary, initialTasks.length]);

  const handleToggleComplete = async (task: FlowchartTask) => {
    const nextStatus: 'open' | 'completed' = task.status === 'completed' ? 'open' : 'completed';
    setUpdatingId(task.id);
    setErrorMsg(null);
    // Optimistic update
    const prevTasks = tasks;
    setTasks((cur) =>
      cur.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: nextStatus,
              completed_at: nextStatus === 'completed' ? new Date().toISOString() : null,
            }
          : t
      )
    );
    try {
      const res = await tasksApi.updateTask(task.id, { status: nextStatus });
      setTasks((cur) =>
        cur.map((t) =>
          t.id === task.id
            ? {
                ...t,
                status: (res.data.status as any) || nextStatus,
                completed_at: res.data.completed_at ?? null,
              }
            : t
        )
      );
    } catch (err: any) {
      setTasks(prevTasks);
      setErrorMsg(err?.response?.data?.detail || 'Failed to update task status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleStatusChange = async (task: FlowchartTask, nextStatus: 'open' | 'in_progress' | 'completed') => {
    setUpdatingId(task.id);
    setErrorMsg(null);
    const prevTasks = tasks;
    setTasks((cur) => cur.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
    try {
      const res = await tasksApi.updateTask(task.id, { status: nextStatus });
      setTasks((cur) =>
        cur.map((t) =>
          t.id === task.id
            ? { ...t, status: (res.data.status as any) || nextStatus, completed_at: res.data.completed_at ?? null }
            : t
        )
      );
    } catch (err: any) {
      setTasks(prevTasks);
      setErrorMsg(err?.response?.data?.detail || 'Failed to update task status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const persistNote = async (taskId: string, content: string) => {
    setSavingNoteId(taskId);
    setErrorMsg(null);
    try {
      const res = await tasksApi.savePersonalNote(taskId, content);
      setTasks((cur) =>
        cur.map((t) => (t.id === taskId ? { ...t, personal_note: res.data.content, note_updated_at: res.data.updated_at } : t))
      );
      setSavedNoteId(taskId);
      setTimeout(() => setSavedNoteId((cur) => (cur === taskId ? null : cur)), 2000);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.detail || 'Failed to save personal note.');
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleNoteInput = (taskId: string, value: string) => {
    setTasks((cur) => cur.map((t) => (t.id === taskId ? { ...t, personal_note: value } : t)));
    if (noteTimersRef.current[taskId]) {
      clearTimeout(noteTimersRef.current[taskId]);
    }
    noteTimersRef.current[taskId] = setTimeout(() => {
      persistNote(taskId, value);
    }, 900);
  };

  if (tasks.length === 0) {
    return (
      <div className="w-full p-4 rounded-xl bg-[#14110B]/90 border border-amber-500/20 text-xs text-slate-400 text-center">
        No assigned tasks found for this filter.
      </div>
    );
  }

  return (
    <div className="w-full mt-1.5 p-3.5 rounded-2xl bg-[#0E0C08]/95 backdrop-blur border border-amber-500/25 space-y-3.5 shadow-[0_8px_30px_rgba(0,0,0,0.45)]">
      {/* ── MY TASK JOURNEY PROGRESS DASHBOARD ── */}
      <div className="space-y-2.5 pb-3 border-b border-amber-500/15">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
              My Task Journey
            </span>
            <p className="text-[10px] text-slate-400">
              Complete tasks, save private notes &amp; track your progress
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-amber-200">{summary.completion_percentage}%</span>
            <button
              onClick={() => setLayoutMode((m) => (m === 'vertical' ? 'horizontal' : 'vertical'))}
              className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1A160E] border border-amber-500/20 text-[10px] text-amber-300 hover:bg-amber-500/10"
              title="Toggle vertical / horizontal flow"
            >
              {layoutMode === 'vertical' ? <Columns className="w-3 h-3" /> : <LayoutList className="w-3 h-3" />}
              {layoutMode === 'vertical' ? 'Horizontal' : 'Vertical'}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2 rounded-full bg-[#1C1810] overflow-hidden border border-amber-500/15">
          <motion.div
            className="h-full bg-gradient-to-r from-amber-500 to-emerald-400"
            initial={{ width: 0 }}
            animate={{ width: `${summary.completion_percentage}%` }}
            transition={{ duration: 0.35 }}
          />
        </div>

        {/* Counters */}
        <div className="grid grid-cols-5 gap-1.5 text-center text-[10px]">
          <div className="p-1.5 rounded-lg bg-[#17130C] border border-white/5">
            <div className="text-slate-400">Total</div>
            <div className="font-bold text-white">{summary.total}</div>
          </div>
          <div className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
            <div className="text-emerald-300">Done</div>
            <div className="font-bold text-emerald-300">{summary.completed}</div>
          </div>
          <div className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <div className="text-amber-300">Active</div>
            <div className="font-bold text-amber-300">{summary.in_progress}</div>
          </div>
          <div className="p-1.5 rounded-lg bg-slate-800/60 border border-white/10">
            <div className="text-slate-300">Pending</div>
            <div className="font-bold text-slate-200">{summary.pending}</div>
          </div>
          <div className="p-1.5 rounded-lg bg-red-500/10 border border-red-500/20">
            <div className="text-red-300">Overdue</div>
            <div className="font-bold text-red-300">{summary.overdue}</div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-300 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ── CONNECTED TASK NODES ── */}
      <div
        className={
          layoutMode === 'horizontal'
            ? 'flex flex-col md:flex-row md:items-stretch gap-2 md:overflow-x-auto pb-1'
            : 'flex flex-col gap-1.5'
        }
      >
        {tasks.map((task, idx) => {
          const isCompleted = task.status === 'completed';
          const isInProgress = task.status === 'in_progress';
          const noteOpen = Boolean(expandedNotes[task.id] || task.personal_note);

          const cardBorder = isCompleted
            ? 'border-emerald-500/40 bg-emerald-950/20'
            : isInProgress
            ? 'border-amber-500/45 bg-amber-950/15'
            : 'border-white/15 bg-[#16130C]/90';

          return (
            <div
              key={task.id}
              className={layoutMode === 'horizontal' ? 'flex flex-col md:flex-row md:items-center gap-2 shrink-0' : 'flex flex-col items-stretch'}
            >
              <motion.div
                layout
                className={`rounded-xl border p-3 transition-colors ${cardBorder} ${
                  layoutMode === 'horizontal' ? 'md:w-72' : 'w-full'
                }`}
              >
                {/* Node Header: Checkbox + Title + Status */}
                <div className="flex items-start gap-2.5">
                  <button
                    onClick={() => handleToggleComplete(task)}
                    disabled={updatingId === task.id}
                    className="mt-0.5 text-amber-400 hover:text-amber-300 shrink-0 disabled:opacity-50"
                    title={isCompleted ? 'Reopen task' : 'Mark completed'}
                  >
                    {updatingId === task.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : isCompleted ? (
                      <CheckSquare className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-semibold leading-snug ${isCompleted ? 'line-through text-emerald-200/80' : 'text-white'}`}>
                      {task.title}
                    </div>
                    {task.description && (
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{task.description}</p>
                    )}
                  </div>

                  <select
                    value={task.status}
                    onChange={(e) => handleStatusChange(task, e.target.value as any)}
                    disabled={updatingId === task.id}
                    className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border bg-[#110F0A] focus:outline-none ${
                      isCompleted
                        ? 'text-emerald-300 border-emerald-500/35'
                        : isInProgress
                        ? 'text-amber-300 border-amber-500/35'
                        : 'text-slate-300 border-white/15'
                    }`}
                  >
                    <option value="open">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>

                {/* Metadata Grid */}
                <div className="mt-2 pt-2 border-t border-white/5 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-400">
                  <div className="flex items-center gap-1 truncate">
                    <Video className="w-3 h-3 text-amber-400/80 shrink-0" />
                    <span className="truncate">{task.meeting_title}</span>
                  </div>
                  <div className="flex items-center gap-1 truncate">
                    <UserIcon className="w-3 h-3 text-amber-400/80 shrink-0" />
                    <span className="truncate">By: {task.assigned_by || 'Host'}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-amber-400/80 shrink-0" />
                    <span className={task.is_overdue && !isCompleted ? 'text-red-400 font-semibold' : ''}>
                      {task.due_date || 'No due date'}
                      {task.is_overdue && !isCompleted ? ' (Overdue)' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 justify-end">
                    <span className={`px-1.5 py-0.2 rounded uppercase font-semibold text-[9px] ${
                      task.priority === 'urgent' || task.priority === 'high'
                        ? 'bg-red-500/15 text-red-300'
                        : task.priority === 'medium'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-slate-700 text-slate-300'
                    }`}>
                      {task.priority}
                    </span>
                  </div>
                </div>

                {isCompleted && task.completed_at && (
                  <div className="mt-1.5 flex items-center gap-1 text-[10px] text-emerald-400/80">
                    <Clock className="w-3 h-3" />
                    Completed {new Date(task.completed_at).toLocaleString()}
                  </div>
                )}

                {/* Personal Notes Editor */}
                <div className="mt-2 pt-2 border-t border-white/5">
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => setExpandedNotes((p) => ({ ...p, [task.id]: !noteOpen }))}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-300 hover:text-amber-200"
                    >
                      <StickyNote className="w-3 h-3" />
                      Personal Notes (Private)
                    </button>
                    {savingNoteId === task.id && (
                      <span className="text-[10px] text-amber-400 flex items-center gap-1">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" /> Saving...
                      </span>
                    )}
                    {savedNoteId === task.id && savingNoteId !== task.id && (
                      <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-2.5 h-2.5" /> Saved
                      </span>
                    )}
                  </div>

                  {noteOpen && (
                    <div className="mt-1.5 space-y-1.5">
                      <textarea
                        rows={2}
                        value={task.personal_note || ''}
                        onChange={(e) => handleNoteInput(task.id, e.target.value)}
                        placeholder="Add private notes (only visible to you)..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0906] border border-amber-500/20 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 resize-y"
                      />
                      <div className="flex justify-end">
                        <button
                          onClick={() => persistNote(task.id, task.personal_note || '')}
                          disabled={savingNoteId === task.id}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-[10px] font-semibold text-amber-300"
                        >
                          <Save className="w-2.5 h-2.5" />
                          Save Note
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>

              {/* Visual Connector Arrow to Next Task Node */}
              {idx < tasks.length - 1 && (
                <div className="flex items-center justify-center py-0.5 text-amber-500/60">
                  {layoutMode === 'horizontal' ? (
                    <ArrowRight className="w-4 h-4 hidden md:block" />
                  ) : (
                    <ArrowDown className="w-4 h-4" />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
