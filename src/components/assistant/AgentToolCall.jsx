import React, { useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Check, Loader2, Mail, MessageSquare, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

function parsedResult(value) {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(String(value || '{}')); } catch { return {}; }
}

function approvalFrom(toolCall) {
  const parsed = parsedResult(toolCall?.results);
  if (parsed.approval_id) return parsed;
  if (parsed.data?.approval_id) return parsed.data;
  if (parsed.result?.approval_id) return parsed.result;
  return null;
}

export default function AgentToolCall({ toolCall }) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const approval = useMemo(() => approvalFrom(toolCall), [toolCall]);
  const failed = ['failed', 'error'].includes(toolCall?.status);
  const running = ['pending', 'running', 'in_progress'].includes(toolCall?.status);

  const confirm = async () => {
    setSending(true);
    try {
      const response = await base44.functions.invoke('sendAgentMessage', { approval_id: approval.approval_id });
      setSent(true);
      toast.success(`Sent to ${response.data.recipients} team member${response.data.recipients === 1 ? '' : 's'}`);
    } catch (error) {
      toast.error(error.response?.data?.error || error.message || 'Could not send this message');
    } finally {
      setSending(false);
    }
  };

  if (approval) {
    return (
      <div className="mt-3 rounded-lg border border-border bg-background p-3 text-left">
        <div className="flex items-center gap-2 text-xs font-medium">
          {approval.channel === 'email' ? <Mail className="h-3.5 w-3.5" /> : <MessageSquare className="h-3.5 w-3.5" />}
          Message awaiting your confirmation
        </div>
        <p className="mt-2 text-xs font-medium">{approval.subject}</p>
        <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{approval.message}</p>
        <p className="mt-2 text-[11px] text-muted-foreground">{approval.recipient_count} recipient(s) · {approval.channel}</p>
        <Button size="sm" className="mt-3 gap-2" onClick={confirm} disabled={sending || sent}>
          {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          {sent ? 'Sent' : sending ? 'Sending…' : 'Confirm send'}
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
      {running && <Loader2 className="h-3 w-3 animate-spin" />}
      {failed && <TriangleAlert className="h-3 w-3 text-destructive" />}
      <span>{failed ? 'Tool failed' : running ? 'Checking live app data…' : 'Live app data checked'}</span>
    </div>
  );
}
