import React, { useRef, useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Sparkles, Send, Loader2, BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import VoiceInputButton from '@/components/common/VoiceInputButton';

const ADMIN_SUGGESTIONS = [
  'Who is on shift right now and who has pending leave?',
  'Which jobs are still open and what should I prioritise?',
  'Summarise our onboarding requirements from the company documents.',
  'How many people do we have against our seat limit?',
];

const EMPLOYEE_SUGGESTIONS = [
  'What jobs and shifts are assigned to me?',
  'Am I clocked in right now?',
  'How many approved hours do I have?',
  'Which forms do I still need to complete?',
];

export default function AssistantChat({ onSourcesUsed = undefined, isAdmin = false }) {
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);
  const suggestions = isAdmin ? ADMIN_SUGGESTIONS : EMPLOYEE_SUGGESTIONS;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const ask = async (text) => {
    const content = String(text || '').trim();
    if (!content || busy) return;
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', content }]);
    setBusy(true);
    try {
      const response = await base44.functions.invoke('companyAssistant', { action: 'ask', question: content });
      const data = response.data || {};
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: data.answer || 'No answer was returned.',
        sources: data.sources || [],
      }]);
      onSourcesUsed?.(data.sources || []);
    } catch (error) {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: error.response?.data?.error || error.message || 'The assistant is unavailable right now.',
        error: true,
      }]);
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col h-full min-h-[520px] rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="text-sm font-medium">Ask about your company</p>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {isAdmin
                    ? 'Answers use live company data and approved knowledge sources.'
                    : 'Answers are limited to your own workforce records and approved company knowledge.'}
                </p>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => ask(suggestion)}
                  className="rounded-lg border border-border p-3 text-left text-sm text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) => (
          <div
            key={index}
            className={cn('flex gap-3', message.role === 'user' ? 'justify-end' : 'justify-start')}
          >
            {message.role === 'assistant' && (
              <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
              </div>
            )}
            <div
              className={cn(
                'max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap',
                message.role === 'user'
                  ? 'bg-primary text-primary-foreground'
                  : message.error
                    ? 'bg-destructive/10 text-destructive border border-destructive/30'
                    : 'bg-muted text-foreground',
              )}
            >
              {message.content}
              {message.sources?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {message.sources.map((source) => (
                    <span key={source.id} className="inline-flex items-center gap-1 rounded-full bg-background/60 px-2 py-0.5 text-[11px] text-muted-foreground">
                      <BookOpen className="h-3 w-3" /> {source.title}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Reading your company data…
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-border p-3">
        <div className="flex items-end gap-2">
          <Textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); ask(question); }
            }}
            placeholder="Ask the assistant…"
            className="min-h-[44px] max-h-32 resize-none"
            rows={1}
          />
          <VoiceInputButton
            disabled={busy}
            onTranscript={text => setQuestion(prev => [prev, text].filter(Boolean).join(' '))}
          />
          <Button onClick={() => ask(question)} disabled={busy || !question.trim()} size="icon" className="h-11 w-11 shrink-0">
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground mt-2">
          {isAdmin
            ? 'Administrator scope: company-wide records.'
            : 'Employee scope: only your own records. Dictation is transcribed on your device.'}
        </p>
      </div>
    </div>
  );
}