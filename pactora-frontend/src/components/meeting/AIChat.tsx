'use client';
import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useMeetingStore } from '@/store/meetingStore';
import { useAuthStore } from '@/store/authStore';
import { Avatar, Badge, Button, cn } from '@/components/ui';
import { Send, MessageSquare, Bot, User, Info } from 'lucide-react';
import { format } from 'date-fns';

export function AIChat({ onSend }: { onSend: (question: string) => void }) {
  const { chatMessages, segments } = useMeetingStore();
  const { user } = useAuthStore();
  const [input, setInput] = useState('');
  const [isWaiting, setIsWaiting] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevMessageCount = useRef(chatMessages.length);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    // Detect when AI answer arrives
    if (chatMessages.length > prevMessageCount.current) {
      const last = chatMessages[chatMessages.length - 1];
      if (last.role === 'assistant') setIsWaiting(false);
    }
    prevMessageCount.current = chatMessages.length;
  }, [chatMessages]);

  const handleSend = () => {
    const q = input.trim();
    if (!q || isWaiting) return;
    setInput('');
    setIsWaiting(true);
    onSend(q);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const hasTranscript = segments.length > 0;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
        <div className="w-8 h-8 bg-primary-500/20 rounded-xl flex items-center justify-center">
          <MessageSquare className="w-4 h-4 text-primary-400" />
        </div>
        <div>
          <div className="text-sm font-semibold text-slate-200">AI Meeting Assistant</div>
          <div className="text-xs text-slate-500">Ask questions about the live meeting</div>
        </div>
      </div>

      {/* Context notice */}
      {!hasTranscript && (
        <div className="mx-3 mt-3 p-3 bg-primary-500/5 border border-primary-500/20 rounded-xl flex gap-2">
          <Info className="w-4 h-4 text-primary-400 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-slate-400">Waiting for meeting transcript to begin. Ask questions once the AI agent joins.</p>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {chatMessages.length === 0 && hasTranscript && (
          <div className="text-center py-8">
            <Bot className="w-10 h-10 text-slate-600 mx-auto mb-2" />
            <p className="text-sm text-slate-500">Ask me anything about the meeting</p>
            <div className="mt-3 space-y-1.5">
              {['What decisions have been made?', 'Who is handling the backend?', 'What are the action items?'].map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => { setInput(suggestion); inputRef.current?.focus(); }}
                  className="block w-full text-left text-xs text-slate-400 hover:text-primary-400 px-3 py-1.5 rounded-lg hover:bg-primary-500/5 transition-colors"
                >
                  &ldquo;{suggestion}&rdquo;
                </button>
              ))}
            </div>
          </div>
        )}

        <AnimatePresence>
          {chatMessages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn('flex gap-2', msg.role === 'user' && 'flex-row-reverse')}
            >
              {msg.role === 'assistant' ? (
                <div className="w-7 h-7 bg-primary-500/20 rounded-full flex items-center justify-center flex-shrink-0">
                  <Bot className="w-3.5 h-3.5 text-primary-400" />
                </div>
              ) : (
                <Avatar name={user?.name || 'You'} size="sm" />
              )}
              <div className={cn(
                'max-w-[85%] rounded-2xl px-3 py-2 text-sm',
                msg.role === 'user'
                  ? 'bg-amber-500 text-black font-medium rounded-tr-sm'
                  : 'bg-surface-light border border-white/5 text-slate-200 rounded-tl-sm'
              )}>
                <p className="leading-relaxed">{msg.content}</p>
                {msg.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 mt-1.5">
                    {msg.has_context ? (
                      <Badge variant="success" className="text-xs">Based on transcript</Badge>
                    ) : (
                      <Badge variant="warning" className="text-xs">No context</Badge>
                    )}
                    <span className="text-xs text-slate-600">{format(new Date(msg.timestamp), 'HH:mm')}</span>
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {isWaiting && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-2">
            <div className="w-7 h-7 bg-primary-500/20 rounded-full flex items-center justify-center flex-shrink-0">
              <Bot className="w-3.5 h-3.5 text-primary-400" />
            </div>
            <div className="bg-surface-light border border-white/5 rounded-2xl rounded-tl-sm px-3 py-2.5">
              <div className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="w-1.5 h-1.5 bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
                ))}
              </div>
            </div>
          </motion.div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="p-3 border-t border-white/5">
        <div className="flex gap-2">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about the meeting..."
            disabled={!hasTranscript}
            className="flex-1 bg-surface-light border border-white/10 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-primary-500 disabled:opacity-50"
          />
          <Button
            size="icon"
            onClick={handleSend}
            disabled={!input.trim() || isWaiting || !hasTranscript}
            className="flex-shrink-0"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
