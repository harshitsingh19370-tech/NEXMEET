'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bot, Globe2, MessageSquare, FileText, Wifi, ChevronRight,
  Play, Users, Zap, Shield, Sparkles, CheckCircle2, X, RefreshCw, Send
} from 'lucide-react';
import Link from 'next/link';
import { NaxmeetLogo } from '@/components/ui/NaxmeetLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { IntelligenceLoop } from '@/components/landing/IntelligenceLoop';

const NAV_LINKS = ['Features', 'Pricing', 'About'];

const HERO_LANGS = [
  {
    code: 'en',
    label: '🇬🇧 English',
    alice: 'We need to finalise the Q4 roadmap by Friday.',
    ravi: 'Yes, I will complete the budget section by Thursday.',
    action: '📋 Action Item: Budget section — Ravi, due Thursday.',
  },
  {
    code: 'hi',
    label: '🇮🇳 Hindi',
    alice: 'हमें शुक्रवार तक Q4 रोडमैप को अंतिम रूप देना होगा।',
    ravi: 'हाँ, मैं गुरुवार तक बजट अनुभाग पूरा कर लूँगा।',
    action: '📋 कार्य: बजट अनुभाग — रवि, गुरुवार तक।',
  },
  {
    code: 'ta',
    label: '🇮🇳 Tamil',
    alice: 'வெள்ளிக்கிழமைக்குள் Q4 திட்டத்தை இறுதி செய்ய வேண்டும்.',
    ravi: 'ஆம், வியாழக்கிழமைக்குள் பட்ஜெட் பகுதியை முடிப்பேன்.',
    action: '📋 செயல் உருப்படி: பட்ஜெட் — ரவி, வியாழன்.',
  },
  {
    code: 'fr',
    label: '🇫🇷 French',
    alice: 'Nous devons finaliser la feuille de route Q4 avant vendredi.',
    ravi: 'Oui, je terminerai la section budget avant jeudi.',
    action: '📋 Tâche : Section budget — Ravi, pour jeudi.',
  },
  {
    code: 'es',
    label: '🇪🇸 Spanish',
    alice: 'Debemos finalizar la hoja de ruta del Q4 antes del viernes.',
    ravi: 'Sí, completaré la sección de presupuesto antes del jueves.',
    action: '📋 Tarea: Sección de presupuesto — Ravi, para el jueves.',
  },
];

const USP_CARDS = [
  {
    id: 'agent',
    icon: Bot,
    title: 'AI Meeting Participant',
    desc: 'NAXMEET joins your live Google Meet, Zoom, or Teams call as an authorized cloud participant.',
    detailTitle: 'Cloud-Independent Admission & Heartbeat',
    detailPoints: [
      'Joins independently of your laptop battery or Wi-Fi',
      'Tracks real lifecycle states: JOIN_REQUESTED → WAITING_FOR_ADMISSION → CAPTURING_AUDIO',
      'Displays verified heartbeat — never fakes an active connection',
    ],
  },
  {
    id: 'bridge',
    icon: Globe2,
    title: 'Live Language Bridge',
    desc: 'Break language barriers with real-time speech transcription and multilingual captions.',
    detailTitle: 'Original Text Preserved + Live Translation',
    detailPoints: [
      'Supports English, Hindi, Tamil, Telugu, French, German, Spanish & more',
      'Every participant chooses their own preferred caption language',
      'Preserves original spoken text alongside translated subtitles',
    ],
  },
  {
    id: 'chat',
    icon: MessageSquare,
    title: 'Live Intelligence',
    desc: 'Ask questions during or after the meeting and get answers grounded in the transcript.',
    detailTitle: 'Evidence-Grounded AI Chat & MCP',
    detailPoints: [
      'Answers strictly from captured transcript segments with speaker citations',
      'Explicitly admits when context is missing — zero hallucinations',
      'Exposes authorized meetings to external AI clients via MCP',
    ],
  },
  {
    id: 'mom',
    icon: FileText,
    title: 'Auto Minutes & Transcript',
    desc: 'Chronological transcripts, decisions, and editable action items ready to copy or export.',
    detailTitle: 'Reviewable Outcomes & One-Click Export',
    detailPoints: [
      'Chronological speaker-wise transcript with Copy & Download .TXT',
      'Structured summary, decisions, owners, and due dates',
      'Editable tasks before sharing with your team or external MCP tools',
    ],
  },
  {
    id: 'continuity',
    icon: Wifi,
    title: 'Meeting Continuity',
    desc: 'Dropped connection? Cloud agent keeps recording and delivers a 2–5 min Smart Catch-Up.',
    detailTitle: 'Zero Lost Context After Disconnections',
    detailPoints: [
      'Sequence-numbered transcript buffer prevents duplicates on reconnect',
      'Automatic Smart Catch-Up panel with speaker-wise timeline & decisions',
      'Visible capture-gap markers if the cloud agent itself loses audio',
    ],
  },
];

const fadeUp = {
  hidden: { opacity: 0, y: 28 },
  show: (i = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.08, duration: 0.55, ease: 'easeOut' as const } }),
};

export default function LandingPage() {
  const [selectedLang, setSelectedLang] = useState('en');
  const [continuityPhase, setContinuityPhase] = useState<'live' | 'dropped' | 'catchup'>('live');
  const [heroAiAnswer, setHeroAiAnswer] = useState<string | null>(null);
  const [activeUsp, setActiveUsp] = useState('agent');
  const [annualBilling, setAnnualBilling] = useState(true);
  const [demoModalOpen, setDemoModalOpen] = useState(false);

  const currentLang = HERO_LANGS.find((l) => l.code === selectedLang) || HERO_LANGS[0];
  const currentUsp = USP_CARDS.find((u) => u.id === activeUsp) || USP_CARDS[0];

  const triggerContinuityDemo = () => {
    setContinuityPhase('dropped');
    setTimeout(() => setContinuityPhase('catchup'), 1300);
  };

  return (
    <div className="min-h-screen bg-[#080705] text-[#FAF3E0] overflow-x-hidden">
      {/* ── Navbar ── */}
      <nav className="fixed top-0 inset-x-0 z-50 flex items-center justify-between px-6 py-3.5 backdrop-blur-xl bg-[#080705]/85 border-b border-amber-500/15">
        <NaxmeetLogo href="/" size="md" />
        <div className="hidden md:flex items-center gap-8">
          {NAV_LINKS.map((link) => (
            <a
              key={link}
              href={`#${link.toLowerCase()}`}
              className="text-sm font-medium text-slate-300 hover:text-amber-300 transition-colors"
            >
              {link}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Link href="/login" className="hidden sm:inline-flex text-sm text-slate-300 hover:text-amber-300 px-4 py-2 rounded-lg transition-colors">
            Login
          </Link>
          <Link
            href="/register"
            className="text-sm font-bold px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-600 hover:from-amber-300 hover:to-yellow-500 text-black transition-all shadow-lg shadow-amber-500/25"
          >
            Start Free
          </Link>
          <ThemeToggle />
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="relative min-h-screen flex items-center justify-center pt-20 overflow-hidden">
        {/* Golden ambient glow orbs */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full bg-amber-500/15 blur-3xl" />
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-yellow-600/15 blur-3xl" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] h-[620px] rounded-full bg-amber-400/5 blur-3xl" />
        </div>

        <div className="relative max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-14 items-center py-16">
          {/* Left: headline + CTAs */}
          <div className="space-y-7">
            <motion.div initial="hidden" animate="show" variants={fadeUp} custom={0}>
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-full px-4 py-2">
                <Sparkles size={12} className="text-amber-400" /> AI Meeting Companion &amp; MCP Platform
              </span>
            </motion.div>

            <motion.h1
              className="text-5xl lg:text-6xl font-black leading-tight tracking-tight"
              initial="hidden"
              animate="show"
              variants={fadeUp}
              custom={1}
            >
              Every Voice{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-yellow-500">
                Understood.
              </span>
              <br />
              Every Decision{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-yellow-500">
                Remembered.
              </span>
            </motion.h1>

            <motion.p className="text-lg text-slate-300/80 max-w-lg leading-relaxed" initial="hidden" animate="show" variants={fadeUp} custom={2}>
              NAXMEET joins your Google Meet, Zoom, and Teams calls as an intelligent cloud participant — transcribing, translating live, and preserving context even if your internet drops.
            </motion.p>

            <motion.div className="flex flex-wrap gap-4" initial="hidden" animate="show" variants={fadeUp} custom={3}>
              <Link
                href="/register"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl font-bold text-sm bg-gradient-to-r from-amber-400 to-yellow-600 hover:from-amber-300 hover:to-yellow-500 text-black transition-all shadow-xl shadow-amber-500/25"
              >
                Get Started Free <ChevronRight size={16} />
              </Link>
              <button
                onClick={() => setDemoModalOpen(true)}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl font-semibold text-sm border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/15 text-amber-200 transition-all"
              >
                <Play size={16} className="text-amber-400" /> Interactive Demo
              </button>
            </motion.div>

            <motion.div className="flex items-center gap-6 pt-1" initial="hidden" animate="show" variants={fadeUp} custom={4}>
              <div className="flex -space-x-2">
                {['A', 'R', 'P', 'K'].map((l) => (
                  <div
                    key={l}
                    className="w-8 h-8 rounded-full border-2 border-[#080705] bg-gradient-to-br from-amber-300 to-yellow-600 text-black flex items-center justify-center text-xs font-extrabold"
                  >
                    {l}
                  </div>
                ))}
              </div>
              <p className="text-sm text-slate-400">
                <span className="text-amber-300 font-semibold">2,000+</span> multilingual teams &amp; builders
              </p>
            </motion.div>
          </div>

          {/* Right: Interactive Live Simulator Card */}
          <motion.div
            className="relative"
            initial={{ opacity: 0, scale: 0.94, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ delay: 0.35, duration: 0.7, ease: 'easeOut' }}
          >
            <div className="bg-[#12100B]/90 backdrop-blur-xl border border-amber-500/25 rounded-2xl p-6 shadow-2xl shadow-amber-500/10 space-y-4">
              {/* Top status bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-amber-500/10">
                <div className="flex items-center gap-2.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${continuityPhase === 'dropped' ? 'bg-amber-400 animate-ping' : 'bg-emerald-400 animate-pulse'}`} />
                  <span className="text-sm font-semibold text-amber-100">
                    {continuityPhase === 'dropped' ? 'Wi-Fi Dropped — Cloud AI Active' : 'Interactive Live Preview'}
                  </span>
                </div>
                <button
                  onClick={continuityPhase === 'live' ? triggerContinuityDemo : () => setContinuityPhase('live')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 transition-colors"
                >
                  <RefreshCw size={12} className={continuityPhase === 'dropped' ? 'animate-spin' : ''} />
                  {continuityPhase === 'live' ? 'Simulate Wi-Fi Drop' : 'Reset Live View'}
                </button>
              </div>

              {/* Language switcher pills */}
              <div className="flex flex-wrap gap-1.5">
                {HERO_LANGS.map((lang) => (
                  <button
                    key={lang.code}
                    onClick={() => setSelectedLang(lang.code)}
                    className={`text-xs px-2.5 py-1 rounded-full font-medium transition-all ${
                      selectedLang === lang.code
                        ? 'bg-gradient-to-r from-amber-400 to-yellow-600 text-black font-bold shadow-sm'
                        : 'bg-[#1C1810] text-slate-300 border border-amber-500/15 hover:border-amber-400/40'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>

              {/* Dynamic content based on continuityPhase */}
              <AnimatePresence mode="wait">
                {continuityPhase === 'dropped' ? (
                  <motion.div
                    key="dropped"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-center space-y-2"
                  >
                    <Wifi className="w-8 h-8 text-amber-400 mx-auto animate-pulse" />
                    <p className="text-sm font-semibold text-amber-200">Your connection was interrupted</p>
                    <p className="text-xs text-slate-400">NAXMEET cloud agent is still capturing &amp; buffering transcript…</p>
                  </motion.div>
                ) : continuityPhase === 'catchup' ? (
                  <motion.div
                    key="catchup"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider">Smart Catch-Up Ready (3m 12s missed)</span>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      <strong>Summary:</strong> Alice &amp; Ravi aligned on the Q4 roadmap and confirmed budget delivery for Thursday.
                    </p>
                    <div className="text-xs text-amber-200 bg-black/30 rounded-lg p-2">
                      ✓ Decision: Launch Q4 beta Friday • Task: Budget — Ravi
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={selectedLang}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="space-y-3"
                  >
                    <div className="bg-[#1C1810] border border-amber-500/10 rounded-xl p-3">
                      <span className="text-xs font-semibold text-amber-400">Alice • 10:04 AM</span>
                      <p className="text-sm text-slate-100 mt-1">{currentLang.alice}</p>
                    </div>
                    <div className="bg-[#1C1810] border border-amber-500/10 rounded-xl p-3">
                      <span className="text-xs font-semibold text-yellow-400">Ravi • 10:04 AM</span>
                      <p className="text-sm text-slate-100 mt-1">{currentLang.ravi}</p>
                    </div>
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                      <span className="text-xs font-semibold text-amber-300">NAXMEET AI</span>
                      <p className="text-sm text-amber-100 mt-1">{currentLang.action}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Quick AI Ask pills */}
              <div className="pt-2 border-t border-amber-500/10 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-slate-400">Ask AI:</span>
                  {[
                    { q: 'What was decided?', a: 'Team agreed to finalize the Q4 roadmap by Friday and complete the budget by Thursday.' },
                    { q: 'Who owns budget?', a: 'Ravi is assigned the budget section (due Thursday), grounded in segment #2.' },
                  ].map((item) => (
                    <button
                      key={item.q}
                      onClick={() => setHeroAiAnswer(item.a)}
                      className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-[#1C1810] hover:bg-amber-500/15 border border-amber-500/20 text-amber-200 transition-colors"
                    >
                      <Send size={10} /> {item.q}
                    </button>
                  ))}
                </div>
                {heroAiAnswer && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="text-xs text-slate-200 bg-black/40 border border-amber-500/20 rounded-lg px-3 py-2 flex items-start justify-between gap-2"
                  >
                    <span><strong className="text-amber-400">AI:</strong> {heroAiAnswer}</span>
                    <button onClick={() => setHeroAiAnswer(null)} className="text-slate-500 hover:text-white"><X size={12} /></button>
                  </motion.div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── Interactive 5 USP Showcase ── */}
      <section id="features" className="py-24 px-6 max-w-7xl mx-auto">
        <div className="text-center mb-14 space-y-3">
          <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">5 Core Capabilities</span>
          <h2 className="text-4xl lg:text-5xl font-black">Built for Real Meetings</h2>
          <p className="text-slate-400 max-w-xl mx-auto">Click any capability below to explore how NAXMEET works end-to-end.</p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
          {USP_CARDS.map((card) => {
            const isSelected = activeUsp === card.id;
            return (
              <button
                key={card.id}
                onClick={() => setActiveUsp(card.id)}
                className={`text-left rounded-2xl p-5 border transition-all ${
                  isSelected
                    ? 'bg-gradient-to-b from-amber-500/15 to-[#12100B] border-amber-400 shadow-lg shadow-amber-500/15'
                    : 'bg-[#12100B]/70 border-amber-500/15 hover:border-amber-400/40'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-yellow-600 text-black flex items-center justify-center mb-4">
                  <card.icon size={20} />
                </div>
                <h3 className="text-base font-bold text-white mb-1.5">{card.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{card.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Active USP Detail Drawer */}
        <motion.div
          key={currentUsp.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#12100B] border border-amber-500/25 rounded-2xl p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
              <currentUsp.icon size={15} /> {currentUsp.title}
            </div>
            <h3 className="text-2xl font-bold text-white">{currentUsp.detailTitle}</h3>
            <ul className="space-y-2">
              {currentUsp.detailPoints.map((pt) => (
                <li key={pt} className="flex items-center gap-2.5 text-sm text-slate-300">
                  <CheckCircle2 size={15} className="text-amber-400 shrink-0" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
          <Link
            href="/register"
            className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-amber-400 to-yellow-600 hover:from-amber-300 hover:to-yellow-500 text-black transition-all"
          >
            Try This Feature <ChevronRight size={16} />
          </Link>
        </motion.div>
      </section>

      {/* ── THE NEXMEET INTELLIGENCE LOOP ── */}
      <IntelligenceLoop />

      {/* ── Interactive Pricing ── */}
      <section id="pricing" className="py-20 px-6 max-w-5xl mx-auto border-t border-amber-500/10">
        <div className="text-center mb-10 space-y-4">
          <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">Plans</span>
          <h2 className="text-4xl font-black">Simple, Transparent Pricing</h2>
          <div className="inline-flex items-center gap-2 p-1 rounded-xl bg-[#12100B] border border-amber-500/20">
            <button
              onClick={() => setAnnualBilling(false)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${!annualBilling ? 'bg-amber-400 text-black' : 'text-slate-400'}`}
            >
              Monthly
            </button>
            <button
              onClick={() => setAnnualBilling(true)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${annualBilling ? 'bg-amber-400 text-black' : 'text-slate-400'}`}
            >
              Annual (Save 20%)
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-[#12100B] border border-amber-500/15 rounded-2xl p-7 space-y-5">
            <div>
              <h3 className="text-xl font-bold text-white">Starter</h3>
              <p className="text-xs text-slate-400 mt-1">For individuals &amp; demo evaluation</p>
            </div>
            <div className="text-4xl font-black text-amber-300">$0 <span className="text-sm font-normal text-slate-500">/ mo</span></div>
            <ul className="space-y-2 text-sm text-slate-300">
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-amber-400" /> Demo Mode + Local Mic Bridge</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-amber-400" /> 12 Caption Languages</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-amber-400" /> Meeting Continuity &amp; Smart Catch-Up</li>
            </ul>
            <Link href="/register" className="block text-center py-3 rounded-xl border border-amber-500/30 hover:bg-amber-500/10 text-amber-300 font-semibold text-sm transition-colors">
              Start Free
            </Link>
          </div>

          <div className="bg-gradient-to-b from-amber-500/10 to-[#12100B] border border-amber-400/50 rounded-2xl p-7 space-y-5 shadow-xl shadow-amber-500/10">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-white">Pro Team</h3>
                <p className="text-xs text-slate-400 mt-1">Real Google Meet / Zoom bots + MCP</p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-400 text-black">Recommended</span>
            </div>
            <div className="text-4xl font-black text-amber-300">
              ${annualBilling ? '19' : '24'} <span className="text-sm font-normal text-slate-500">/ user / mo</span>
            </div>
            <ul className="space-y-2 text-sm text-slate-300">
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-amber-400" /> Cloud AI Participant (Recall.ai / Meet)</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-amber-400" /> Streaming STT + Speaker Diarization</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-amber-400" /> Remote MCP Server + External Integrations</li>
            </ul>
            <Link href="/register" className="block text-center py-3 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-600 hover:from-amber-300 hover:to-yellow-500 text-black font-bold text-sm transition-all">
              Launch Pro Workspace
            </Link>
          </div>
        </div>
      </section>

      {/* ── CTA Banner ── */}
      <section className="py-20 px-6">
        <div className="max-w-4xl mx-auto">
          <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-amber-500/15 via-[#12100B] to-yellow-600/10 border border-amber-500/25 p-10 text-center space-y-6">
            <Shield className="w-10 h-10 text-amber-400 mx-auto" />
            <h2 className="text-3xl lg:text-4xl font-black">Ready to make every meeting count?</h2>
            <p className="text-slate-300/80 max-w-lg mx-auto text-sm">
              Explicit participant consent, encrypted credentials, and real-time multilingual intelligence.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-xl font-bold bg-gradient-to-r from-amber-400 to-yellow-600 hover:from-amber-300 hover:to-yellow-500 text-black transition-all shadow-xl shadow-amber-500/25"
              >
                Create Free Account <ChevronRight size={18} />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl font-semibold border border-amber-500/30 hover:bg-amber-500/10 text-amber-200 transition-all"
              >
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-amber-500/10 py-10 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <NaxmeetLogo href="/" size="sm" />
          <div className="flex items-center gap-6 text-sm text-slate-400">
            <a href="#features" className="hover:text-amber-300 transition-colors">Features</a>
            <a href="#pricing" className="hover:text-amber-300 transition-colors">Pricing</a>
            <Link href="/mcp-developer" className="hover:text-amber-300 transition-colors">MCP Docs</Link>
          </div>
          <p className="text-sm text-slate-500">© 2026 NAXMEET. All rights reserved.</p>
        </div>
      </footer>

      {/* ── Interactive Demo Modal ── */}
      <AnimatePresence>
        {demoModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#12100B] border border-amber-500/30 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-amber-400 font-bold">
                  <Users size={18} /> Interactive NAXMEET Walkthrough
                </div>
                <button onClick={() => setDemoModalOpen(false)} className="text-slate-400 hover:text-white">
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-3 text-sm text-slate-300">
                <p>Experience the full flow in 60 seconds:</p>
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300">
                  <li>Create a free account and pick your preferred language.</li>
                  <li>Go to <strong>Start New Meeting</strong> and enter <code className="text-amber-300">mock://demo.naxmeet.ai</code> (or your Google Meet URL).</li>
                  <li>Watch live multilingual captions, test <strong>Simulate Wi-Fi Drop</strong> / refresh for Smart Catch-Up, and ask the AI Assistant.</li>
                  <li>Click <strong>End Meeting</strong> to copy or download your final chronological transcript.</li>
                </ol>
              </div>
              <div className="flex gap-3 pt-2">
                <Link
                  href="/register"
                  className="flex-1 text-center py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-600 text-black font-bold text-sm"
                >
                  Launch Live Demo
                </Link>
                <button
                  onClick={() => setDemoModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-amber-500/20 text-slate-300 text-sm hover:bg-white/5"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
