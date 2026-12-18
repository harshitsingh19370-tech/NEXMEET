'use client';
import { useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useMeetingStore } from '@/store/meetingStore';
import { Avatar, Badge, cn } from '@/components/ui';
import { format } from 'date-fns';

function getTextToShow(segment: any, selectedLanguage: string) {
  if (selectedLanguage === segment.source_language || selectedLanguage === 'en') {
    return { main: segment.source_text, translation: null };
  }
  const translated = segment.translations?.[selectedLanguage];
  return {
    main: segment.source_text,
    translation: translated || null,
  };
}

const SPEAKER_COLORS = [
  'text-amber-400', 'text-amber-300', 'text-pink-400', 'text-cyan-400',
  'text-emerald-400', 'text-amber-400', 'text-rose-400', 'text-sky-400',
];

export function LiveTranscript() {
  const { segments, selectedLanguage } = useMeetingStore();
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const userScrolledUp = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = container;
      userScrolledUp.current = scrollHeight - scrollTop - clientHeight > 100;
    };
    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!userScrolledUp.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [segments]);

  const speakerColorMap = new Map<string, string>();
  let colorIndex = 0;
  segments.forEach((seg) => {
    if (!speakerColorMap.has(seg.speaker_id)) {
      speakerColorMap.set(seg.speaker_id, SPEAKER_COLORS[colorIndex % SPEAKER_COLORS.length]);
      colorIndex++;
    }
  });

  if (segments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-8">
        <div className="w-16 h-16 rounded-full bg-surface-light flex items-center justify-center mb-4 animate-pulse-soft">
          <svg className="w-8 h-8 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
          </svg>
        </div>
        <p className="text-slate-400 font-medium">Waiting for transcript</p>
        <p className="text-slate-600 text-sm mt-1">The AI agent is joining the meeting...</p>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="h-full overflow-y-auto px-4 py-4 space-y-3 scroll-smooth">
      <AnimatePresence initial={false}>
        {segments.map((segment) => {
          const { main, translation } = getTextToShow(segment, selectedLanguage);
          const speakerColor = speakerColorMap.get(segment.speaker_id) || SPEAKER_COLORS[0];
          const isLowConfidence = segment.confidence < 0.7;

          return (
            <motion.div
              key={segment.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className={cn(
                'group flex gap-3',
                segment.is_catchup && 'pl-2 border-l-2 border-primary-500/40'
              )}
            >
              <Avatar name={segment.speaker_name} size="sm" className="mt-0.5 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className={cn('text-xs font-semibold', speakerColor)}>
                    {segment.speaker_name}
                  </span>
                  <span className="text-xs text-slate-600">
                    {segment.start_time ? format(new Date(segment.start_time), 'HH:mm:ss') : ''}
                  </span>
                  {segment.is_catchup && (
                    <Badge variant="muted" className="text-xs">Catch-up</Badge>
                  )}
                  {isLowConfidence && (
                    <Badge variant="warning" className="text-xs">Low confidence</Badge>
                  )}
                </div>
                <p className={cn(
                  'text-sm leading-relaxed font-mono',
                  isLowConfidence ? 'text-slate-500' : 'text-slate-200'
                )}>
                  {main}
                </p>
                {translation && (
                  <p className="text-sm text-slate-500 mt-0.5 italic font-mono">
                    {translation}
                  </p>
                )}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
      <div ref={bottomRef} />
    </div>
  );
}
