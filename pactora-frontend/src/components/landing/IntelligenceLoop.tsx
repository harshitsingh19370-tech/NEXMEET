'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useInView, useReducedMotion } from 'framer-motion';
import {
  Link2,
  Mic,
  WifiOff,
  Wifi,
  Sparkles,
  CheckCircle2,
  Globe,
  Cpu,
  FileText,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';

interface LoopStep {
  id: number;
  code: string;
  label: string;
  title: string;
  description: string;
  angleDeg: number; // 0 deg = 3 o'clock, clockwise
  icon: React.ComponentType<{ className?: string }>;
}

const LOOP_STEPS: LoopStep[] = [
  {
    id: 0,
    code: '01',
    label: 'CONNECT',
    title: 'Every Meeting Starts with a Connection',
    description:
      'Paste your Google Meet, Zoom, or Microsoft Teams link. NEXMEET securely connects through an authorized cloud AI agent with participant consent.',
    angleDeg: 225, // Top-Left
    icon: Link2,
  },
  {
    id: 1,
    code: '02',
    label: 'CAPTURE',
    title: 'Every Voice. Captured and Understood.',
    description:
      'NEXMEET captures meeting audio, identifies speakers, generates live transcripts, and bridges language barriers with multilingual captions and supported translated audio.',
    angleDeg: 315, // Top-Right
    icon: Mic,
  },
  {
    id: 2,
    code: '03',
    label: 'CONTINUE',
    title: 'Your Meeting Never Loses Its Context.',
    description:
      'Ask questions during the meeting, recover missed minutes after reconnecting, and continue from where you left off with cloud-agent continuity.',
    angleDeg: 45, // Bottom-Right
    icon: Wifi,
  },
  {
    id: 3,
    code: '04',
    label: 'CONNECT INTELLIGENCE',
    title: 'Turn Conversations into Connected Decisions.',
    description:
      'Review verified transcripts, generate meeting minutes, track decisions and action items, and securely connect meeting intelligence to external MCP-compatible clients.',
    angleDeg: 135, // Bottom-Left
    icon: Cpu,
  },
];

const ORBIT_CX = 210;
const ORBIT_CY = 210;
const ORBIT_R = 162;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function StepVisual({ stepId }: { stepId: number }) {
  if (stepId === 0) {
    return (
      <div className="mt-3 p-3 rounded-xl bg-[#0B0906]/90 border border-amber-500/25 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-mono text-amber-200/90 truncate">https://meet.google.com/abc-defg-hij</span>
          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold">
            <ShieldCheck className="w-3 h-3" /> Consent Verified
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-1 flex-1 rounded-full bg-amber-500/15 overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-amber-400 to-yellow-200"
              initial={{ width: '0%' }}
              animate={{ width: '100%' }}
              transition={{ duration: 1.1, ease: 'easeOut' }}
            />
          </div>
          <span className="text-[10px] text-amber-300 font-medium">Connection Established</span>
        </div>
      </div>
    );
  }

  if (stepId === 1) {
    return (
      <div className="mt-3 p-3 rounded-xl bg-[#0B0906]/90 border border-amber-500/25 space-y-2.5">
        {/* Waveform */}
        <div className="flex items-center gap-1 h-5">
          {[0.4, 0.9, 0.6, 1, 0.75, 0.5, 0.85, 0.65, 0.95, 0.45, 0.8, 0.55].map((h, i) => (
            <motion.span
              key={i}
              className="w-1 rounded-full bg-gradient-to-t from-amber-600 to-amber-300"
              animate={{ height: [`${h * 8}px`, `${h * 18}px`, `${h * 8}px`] }}
              transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.08 }}
            />
          ))}
          <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-amber-300 font-medium">
            <Globe className="w-3 h-3" /> EN <ArrowRight className="w-2.5 h-2.5" /> HI / TA
          </span>
        </div>
        <div className="space-y-1 text-[11px]">
          <div className="text-slate-200">
            <span className="text-amber-400 font-semibold">Speaker A:</span> &ldquo;Let&apos;s finalize the launch by Friday.&rdquo;
          </div>
          <div className="text-amber-200/80 italic">
            &ldquo;आइए शुक्रवार तक लॉन्च को अंतिम रूप दें।&rdquo;
          </div>
        </div>
      </div>
    );
  }

  if (stepId === 2) {
    return (
      <div className="mt-3 p-3 rounded-xl bg-[#0B0906]/90 border border-amber-500/25 space-y-2">
        <div className="flex items-center justify-between text-[10px]">
          <span className="inline-flex items-center gap-1 text-rose-300 bg-rose-500/10 border border-rose-500/25 px-2 py-0.5 rounded-full">
            <WifiOff className="w-3 h-3" /> Device Reconnecting
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> Cloud Agent Active
          </span>
        </div>
        <div className="text-[11px] text-slate-300 flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Buffered transcript catch-up delivered on reconnect.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 p-3 rounded-xl bg-[#0B0906]/90 border border-amber-500/25 space-y-2">
      <div className="grid grid-cols-2 gap-2 text-[10px]">
        <div className="p-2 rounded-lg bg-[#16130D] border border-amber-500/15">
          <div className="text-amber-400 font-semibold flex items-center gap-1">
            <FileText className="w-3 h-3" /> Decision
          </div>
          <div className="text-slate-300 mt-0.5 truncate">Launch approved for Friday</div>
        </div>
        <div className="p-2 rounded-lg bg-[#16130D] border border-amber-500/15">
          <div className="text-emerald-400 font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Action Item
          </div>
          <div className="text-slate-300 mt-0.5 truncate">Sync via MCP Clients</div>
        </div>
      </div>
      <div className="flex items-center justify-between text-[10px] text-amber-300/85 pt-0.5">
        <span>NEXMEET Core</span>
        <span className="flex-1 mx-2 border-t border-dashed border-amber-500/40" />
        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30">MCP Nodes</span>
      </div>
    </div>
  );
}

export function IntelligenceLoop() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(sectionRef, { once: true, amount: 0.25 });
  const prefersReducedMotion = useReducedMotion();

  const [phase, setPhase] = useState<'idle' | 'intro' | 'guided' | 'overview'>('idle');
  const [activeStep, setActiveStep] = useState<number>(0);
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  // Start guided sequence when scrolled into view
  useEffect(() => {
    if (!isInView) return;
    if (prefersReducedMotion) {
      setPhase('overview');
      setRevealedCount(4);
      setActiveStep(0);
      return;
    }
    if (phase === 'idle') {
      setPhase('intro');
    }
  }, [isInView, prefersReducedMotion, phase]);

  // Sequential guided reveal + continuous loop (pauses while hovered)
  useEffect(() => {
    if (isPaused || prefersReducedMotion) return;

    if (phase === 'intro') {
      const t = setTimeout(() => {
        setPhase('guided');
        setActiveStep(0);
        setRevealedCount(1);
      }, 900);
      return () => clearTimeout(t);
    }

    if (phase === 'guided') {
      const t = setTimeout(() => {
        if (activeStep < 3) {
          const next = activeStep + 1;
          setActiveStep(next);
          setRevealedCount((c) => Math.max(c, next + 1));
        } else {
          setPhase('overview');
          setActiveStep(0);
        }
      }, 2400);
      return () => clearTimeout(t);
    }

    if (phase === 'overview') {
      const t = setTimeout(() => {
        setActiveStep((prev) => (prev + 1) % 4);
      }, 2600);
      return () => clearTimeout(t);
    }
  }, [phase, activeStep, isPaused, prefersReducedMotion]);

  function handleSelectStep(idx: number) {
    setActiveStep(idx);
    setRevealedCount(4);
    setPhase('overview');
  }

  function handleHoverStep(idx: number) {
    setIsPaused(true);
    setActiveStep(idx);
    setRevealedCount(4);
    setPhase('overview');
  }

  const currentAngle = LOOP_STEPS[activeStep]?.angleDeg ?? 225;
  const markerPos = polarToCartesian(ORBIT_CX, ORBIT_CY, ORBIT_R, currentAngle);
  const progressFraction = phase === 'overview' ? 1 : Math.max(0.15, (activeStep + 1) / 4);

  return (
    <section
      id="about"
      ref={sectionRef}
      className="relative py-24 px-6 max-w-7xl mx-auto border-t border-amber-500/15 overflow-hidden"
    >
      {/* Subtle radial gold backdrop */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(212,175,55,0.08)_0%,transparent_65%)]"
      />

      {/* Section Header */}
      <div className="relative text-center max-w-3xl mx-auto mb-16 space-y-3">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
          THE NEXMEET INTELLIGENCE LOOP
        </span>
        <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
          One Meeting.{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#E8D39B] via-[#D4AF37] to-[#B58A2A]">
            Four Intelligent Moves.
          </span>
        </h2>
        <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
          From the first connection to the final decision, NEXMEET keeps every conversation moving forward.
        </p>
      </div>

      {/* Main Layout: Left Panels — Center Circular Orbit — Right Panels */}
      <div className="relative grid grid-cols-1 lg:grid-cols-[1fr_420px_1fr] gap-8 items-center">
        {/* LEFT COLUMN: Step 01 (top) & Step 04 (bottom) */}
        <div className="space-y-6 order-2 lg:order-1">
          {[LOOP_STEPS[0], LOOP_STEPS[3]].map((step) => {
            const isVisible = phase === 'overview' || step.id < revealedCount;
            const isActive = activeStep === step.id;
            const Icon = step.icon;

            return (
              <AnimatePresence key={step.id}>
                {isVisible && (
                  <motion.div
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.97 }}
                    animate={{
                      opacity: phase === 'overview' || isActive ? 1 : 0.55,
                      y: 0,
                      scale: isActive ? 1.02 : 1,
                    }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                    onClick={() => handleSelectStep(step.id)}
                    onMouseEnter={() => handleHoverStep(step.id)}
                    onMouseLeave={() => setIsPaused(false)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleSelectStep(step.id); }}
                    className={`cursor-pointer rounded-2xl p-5 backdrop-blur-md transition-all border ${
                      isActive
                        ? 'bg-[#15120C]/95 border-amber-400/60 shadow-[0_0_32px_rgba(212,175,55,0.16)]'
                        : 'bg-[#100E09]/80 border-amber-500/15 hover:border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-mono font-bold tracking-widest text-amber-400">
                        {step.code} — {step.label}
                      </span>
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center border ${
                        isActive ? 'bg-amber-500/20 border-amber-400/50 text-amber-300' : 'bg-[#1B170F] border-amber-500/20 text-amber-400/70'
                      }`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <h3 className="text-base font-bold text-white leading-snug">{step.title}</h3>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{step.description}</p>
                    {isActive && <StepVisual stepId={step.id} />}
                  </motion.div>
                )}
              </AnimatePresence>
            );
          })}
        </div>

        {/* CENTER COLUMN: Interactive Circular Orbit */}
        <div className="relative flex items-center justify-center order-1 lg:order-2">
          <div className="relative w-[320px] h-[320px] sm:w-[420px] sm:h-[420px]">
            <svg viewBox="0 0 420 420" className="w-full h-full overflow-visible">
              <defs>
                <linearGradient id="goldOrbitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#E8D39B" />
                  <stop offset="50%" stopColor="#D4AF37" />
                  <stop offset="100%" stopColor="#B58A2A" />
                </linearGradient>
                <radialGradient id="centerGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(212,175,55,0.28)" />
                  <stop offset="70%" stopColor="rgba(212,175,55,0.06)" />
                  <stop offset="100%" stopColor="rgba(212,175,55,0)" />
                </radialGradient>
              </defs>

              {/* Soft center glow */}
              <circle cx={ORBIT_CX} cy={ORBIT_CY} r={120} fill="url(#centerGlow)" />

              {/* Outer subtle dashed ring */}
              <circle
                cx={ORBIT_CX}
                cy={ORBIT_CY}
                r={ORBIT_R + 20}
                fill="none"
                stroke="rgba(212,175,55,0.14)"
                strokeWidth="1"
                strokeDasharray="4 6"
              />

              {/* Base orbital track */}
              <circle
                cx={ORBIT_CX}
                cy={ORBIT_CY}
                r={ORBIT_R}
                fill="none"
                stroke="rgba(212,175,55,0.18)"
                strokeWidth="2"
              />

              {/* Self-drawing / glowing progress orbital trail */}
              <motion.circle
                cx={ORBIT_CX}
                cy={ORBIT_CY}
                r={ORBIT_R}
                fill="none"
                stroke="url(#goldOrbitGrad)"
                strokeWidth="3"
                strokeLinecap="round"
                transform={`rotate(-135 ${ORBIT_CX} ${ORBIT_CY})`}
                initial={{ pathLength: 0 }}
                animate={{ pathLength: phase === 'idle' ? 0 : progressFraction }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.9, ease: 'easeInOut' }}
              />

              {/* Connector lines from active checkpoint to center NEXMEET logo */}
              {LOOP_STEPS.map((step) => {
                const pos = polarToCartesian(ORBIT_CX, ORBIT_CY, ORBIT_R, step.angleDeg);
                const isActive = activeStep === step.id && phase !== 'idle';
                return (
                  <line
                    key={`line-${step.id}`}
                    x1={ORBIT_CX}
                    y1={ORBIT_CY}
                    x2={pos.x}
                    y2={pos.y}
                    stroke={isActive ? 'rgba(232,211,155,0.5)' : 'rgba(212,175,55,0.08)'}
                    strokeWidth={isActive ? '1.5' : '1'}
                    strokeDasharray={isActive ? 'none' : '3 4'}
                  />
                );
              })}

              {/* 4 Checkpoint Nodes */}
              {LOOP_STEPS.map((step) => {
                const pos = polarToCartesian(ORBIT_CX, ORBIT_CY, ORBIT_R, step.angleDeg);
                const isActive = activeStep === step.id;
                const isReached = phase === 'overview' || step.id < revealedCount;

                return (
                  <g
                    key={`node-${step.id}`}
                    onClick={() => handleSelectStep(step.id)}
                    onMouseEnter={() => handleHoverStep(step.id)}
                    onMouseLeave={() => setIsPaused(false)}
                    className="cursor-pointer"
                  >
                    {isActive && (
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={24}
                        fill="rgba(212,175,55,0.18)"
                      />
                    )}
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={16}
                      fill={isActive ? '#D4AF37' : isReached ? '#1B170F' : '#0E0C08'}
                      stroke={isActive ? '#E8D39B' : isReached ? 'rgba(212,175,55,0.65)' : 'rgba(212,175,55,0.25)'}
                      strokeWidth="2"
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill={isActive ? '#080808' : '#E8D39B'}
                    >
                      {step.code}
                    </text>
                  </g>
                );
              })}

              {/* Traveling NEXMEET Logo-Inspired Orbital Marker */}
              {phase !== 'idle' && (
                <motion.g
                  animate={{
                    x: markerPos.x,
                    y: markerPos.y,
                  }}
                  transition={{
                    type: 'spring',
                    stiffness: 90,
                    damping: 18,
                  }}
                >
                  <circle cx={0} cy={0} r={9} fill="#E8D39B" opacity={0.28} />
                  <circle cx={0} cy={0} r={5} fill="#D4AF37" stroke="#FFF6D6" strokeWidth="1.5" />
                </motion.g>
              )}
            </svg>

            {/* Center NEXMEET Logo Core */}
            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              animate={
                phase === 'idle'
                  ? { opacity: 0, scale: 0.85 }
                  : prefersReducedMotion
                    ? { opacity: 1, scale: 1 }
                    : { opacity: 1, scale: [1, 1.04, 1] }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.3 }
                  : {
                      opacity: { duration: 0.6 },
                      scale: { duration: 3.4, repeat: Infinity, ease: 'easeInOut' },
                    }
              }
              className="absolute inset-0 m-auto w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#0C0A07]/95 border border-amber-400/45 shadow-[0_0_45px_rgba(212,175,55,0.3)] flex flex-col items-center justify-center p-3 backdrop-blur-md"
            >
              <img
                src="/naxmeet-icon.png"
                alt="NEXMEET"
                className="w-14 h-14 sm:w-16 sm:h-16 object-contain select-none"
              />
              <span className="mt-1.5 text-[10px] font-bold tracking-[0.22em] text-amber-300">
                NEXMEET
              </span>
            </motion.div>
          </div>
        </div>

        {/* RIGHT COLUMN: Step 02 (top) & Step 03 (bottom) */}
        <div className="space-y-6 order-3">
          {[LOOP_STEPS[1], LOOP_STEPS[2]].map((step) => {
            const isVisible = phase === 'overview' || step.id < revealedCount;
            const isActive = activeStep === step.id;
            const Icon = step.icon;

            return (
              <AnimatePresence key={step.id}>
                {isVisible && (
                  <motion.div
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.97 }}
                    animate={{
                      opacity: phase === 'overview' || isActive ? 1 : 0.55,
                      y: 0,
                      scale: isActive ? 1.02 : 1,
                    }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                    onClick={() => handleSelectStep(step.id)}
                    onMouseEnter={() => handleHoverStep(step.id)}
                    onMouseLeave={() => setIsPaused(false)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleSelectStep(step.id); }}
                    className={`cursor-pointer rounded-2xl p-5 backdrop-blur-md transition-all border ${
                      isActive
                        ? 'bg-[#15120C]/95 border-amber-400/60 shadow-[0_0_32px_rgba(212,175,55,0.16)]'
                        : 'bg-[#100E09]/80 border-amber-500/15 hover:border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-mono font-bold tracking-widest text-amber-400">
                        {step.code} — {step.label}
                      </span>
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center border ${
                        isActive ? 'bg-amber-500/20 border-amber-400/50 text-amber-300' : 'bg-[#1B170F] border-amber-500/20 text-amber-400/70'
                      }`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <h3 className="text-base font-bold text-white leading-snug">{step.title}</h3>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{step.description}</p>
                    {isActive && <StepVisual stepId={step.id} />}
                  </motion.div>
                )}
              </AnimatePresence>
            );
          })}
        </div>
      </div>
    </section>
  );
}
