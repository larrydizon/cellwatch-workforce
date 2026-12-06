import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Sparkles, Send, Loader2, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import VoiceInputButton from '@/components/common/VoiceInputButton';
import AgentToolCall from '@/components/assistant/AgentToolCall';

const AGENT_NAME = 'cellwatch_workforce';
const ADMIN_SUGGESTIONS = [
  'What is happening across the company right now?',
  'Who is clocked in and which jobs are they working on?',
  'Which timesheets and forms still need attention?',
  'Draft a chat message reminding anyone not clocked in.',
];
const EMPLOYEE_SUGGESTIONS = [
  'What jobs and shifts are assigned to me?',
  'Am I clocked in right now?',
  'How many approved hours do I have?',
  'Which forms do I still need to complete?',
];
const rows = (value) => Array.isArray(value) ? value : value?.conversations || value?.items || [];

export default function AssistantChat({ isAdmin = false }) {
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const endRef = useRef(null);
  const suggestions = isAdmin ? ADMIN_SUGGESTIONS : EMPLOYEE_SUGGESTIONS;

  const openConversation = async (fresh = false) => {
    setBusy(true);
    setError('');
    try {
      let current;
      if (!fresh) {
        const existing = rows(await base44.agents.listConversations({ agent_name: AGENT_NAME }));
        if (existing[0]?.id) current = await base44.agents.getConversation(existing[0].id);
      }
      if (!current) {
        current = await base44.agents.createConversation({
          agent_name: AGENT_NAME,
          metadata: { name: 'Cellwatch Assistant', description: 'Workforce operations conversation' },
        });
      }
      setConversation(current);
      setMessages(current.messages || []);
    } catch (failure) {
      setError(failure.message || 'Could not start the workforce agent');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { openConversation(); }, []);

  useEffect(() => {
    if (!conversation?.id) return undefined;
    const unsubscribe = base44.agents.subscribeToConversation(conversation.id, (data) => {
      setConversation(data);
      setMessages(data.messages || []);
      const last = (data.messages || []).at(-1);
      if (last?.role === 'assistant') setBusy(false);
    });
    return () => unsubscribe?.();
  }, [conversation?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const ask = async (text) => {
    const content = String(text || '').trim();
    if (!content || busy || !conversation) return;
    setQuestion('');
    setBusy(true);
    setMessages((previous) => [...previous, { role: 'user', content }]);
    try {
      await base44.agents.addMessage(conversation, { role: 'user', content });
    } catch (failure) {
      setError(failure.message || 'The workforce agent could not answer');
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[560px] flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <p className="text-sm font-medium">Cellwatch Workforce Agent</p>
          <p className="text-xs text-muted-foreground">Persistent, role-scoped conversations</p>
        </div>
        <Button variant="outline" size="sm" className="gap-2" onClick={() => openConversation(true)} disabled={busy}>
          <Plus className="h-3.5 w-3.5" /> New conversation
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 && !busy && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                <Sparkles className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="text-sm font-medium">Ask about your workforce</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Answers use live app data. Team messages always require your confirmation.
                </p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {suggestions.map((suggestion) => (
                <button key={suggestion} type="button" onClick={() => ask(suggestion)}
                  className="rounded-lg border border-border p-3 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground">
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) => (
          <div key={message.id || index} className={cn('flex gap-3', message.role === 'user' ? 'justify-end' : 'justify-start')}>
            {message.role === 'assistant' && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
              </div>
            )}
            <div className={cn('max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm',
              message.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground')}>
              {message.role === 'assistant'
                ? <ReactMarkdown className="prose prose-sm max-w-none dark:prose-invert">{message.content || ''}</ReactMarkdown>
                : <p className="whitespace-pre-wrap">{message.content}</p>}
              {message.tool_calls?.map((toolCall, toolIndex) => (
                <AgentToolCall key={toolCall.id || toolIndex} toolCall={toolCall} />
              ))}
            </div>
          </div>
        ))}

        {busy && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Agent is working…</div>}
        {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <div ref={endRef} />
      </div>

      <div className="border-t border-border p-3">
        <div className="flex items-end gap-2">
          <Textarea value={question} onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); ask(question); } }}
            placeholder="Ask the workforce agent…" className="min-h-[44px] max-h-32 resize-none" rows={1} />
          <VoiceInputButton disabled={busy} onTranscript={(text) => setQuestion((previous) => [previous, text].filter(Boolean).join(' '))} />
          <Button onClick={() => ask(question)} disabled={busy || !question.trim() || !conversation} size="icon" className="h-11 w-11 shrink-0">
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {isAdmin ? 'Company scope. Email and chat sends require confirmation.' : 'Employee scope: only your own records.'}
        </p>
      </div>
    </div>
  );
}
