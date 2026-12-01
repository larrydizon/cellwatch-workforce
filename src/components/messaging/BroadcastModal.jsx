import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Check, Mail, MessageSquare, Users, Megaphone } from 'lucide-react';
import { toast } from 'sonner';
import { listDirectoryMembers } from '@/lib/employeeDirectory';
import { cn } from '@/lib/utils';

const CHANNELS = [
  { key: 'chat', label: 'In-app chat', icon: MessageSquare, hint: 'Announcement thread plus notification' },
  { key: 'email', label: 'Email', icon: Mail, hint: 'Sent to each person’s inbox' },
  { key: 'both', label: 'Both', icon: Megaphone, hint: 'Chat and email' },
];

export default function BroadcastModal({ open, onOpenChange, user }) {
  const [channel, setChannel] = useState('chat');
  const [audience, setAudience] = useState('all');
  const [selected, setSelected] = useState([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const { data: people = [] } = useQuery({
    queryKey: ['broadcast-people', user?.organization_id],
    queryFn: listDirectoryMembers,
    enabled: open && !!user?.organization_id,
  });

  const team = people.filter((person) => person.email && person.email !== user?.email);

  useEffect(() => {
    if (!open) {
      setSelected([]);
      setAudience('all');
      setChannel('chat');
      setSubject('');
      setMessage('');
    }
  }, [open]);

  const toggle = (email) => setSelected((prev) =>
    prev.includes(email) ? prev.filter((value) => value !== email) : [...prev, email]);

  const send = async () => {
    if (!message.trim()) { toast.error('Write a message first'); return; }
    if (audience === 'selected' && selected.length === 0) { toast.error('Choose at least one person'); return; }
    setSending(true);
    try {
      const response = await base44.functions.invoke('broadcastCommand', {
        channel,
        recipients: audience,
        emails: audience === 'selected' ? selected : [],
        subject: subject.trim(),
        message: message.trim(),
      });
      const result = response.data || {};
      toast.success(
        `Sent to ${result.recipients || 0} ${result.recipients === 1 ? 'person' : 'people'}` +
        (channel !== 'chat' ? ` · ${result.emails_sent || 0} email${result.emails_sent === 1 ? '' : 's'} delivered` : ''),
      );
      onOpenChange(false);
    } catch (error) {
      toast.error(error.response?.data?.error || error.message || 'Could not send this message');
    }
    setSending(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Message your team</DialogTitle>
          <DialogDescription>Reaches only people in your company.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Send via</Label>
            <div className="grid grid-cols-3 gap-2 mt-2">
              {CHANNELS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setChannel(option.key)}
                  className={cn(
                    'rounded-lg border p-2.5 text-left transition-colors',
                    channel === option.key ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50',
                  )}
                >
                  <option.icon className="h-4 w-4 mb-1" />
                  <p className="text-sm font-medium">{option.label}</p>
                  <p className="text-[11px] text-muted-foreground leading-tight">{option.hint}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Recipients</Label>
            <div className="flex gap-2 mt-2">
              <Button
                type="button" size="sm" variant={audience === 'all' ? 'default' : 'outline'}
                className="gap-2" onClick={() => setAudience('all')}
              >
                <Users className="h-3.5 w-3.5" /> Everyone ({team.length})
              </Button>
              <Button
                type="button" size="sm" variant={audience === 'selected' ? 'default' : 'outline'}
                onClick={() => setAudience('selected')}
              >
                Choose people
              </Button>
            </div>

            {audience === 'selected' && (
              <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                {team.map((person) => {
                  const isSelected = selected.includes(person.email);
                  return (
                    <button
                      key={person.email}
                      type="button"
                      onClick={() => toggle(person.email)}
                      className="w-full flex items-center gap-3 p-2.5 text-left hover:bg-muted/50"
                    >
                      <span className={cn(
                        'h-4 w-4 rounded border flex items-center justify-center shrink-0',
                        isSelected ? 'bg-primary border-primary' : 'border-input',
                      )}>
                        {isSelected && <Check className="h-3 w-3 text-primary-foreground" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm truncate">{person.full_name || person.email}</span>
                        <span className="block text-xs text-muted-foreground truncate">{person.email}</span>
                      </span>
                    </button>
                  );
                })}
                {team.length === 0 && (
                  <p className="p-3 text-sm text-muted-foreground">No other people in your company yet.</p>
                )}
              </div>
            )}
          </div>

          <div>
            <Label htmlFor="broadcast-subject" className="text-xs uppercase tracking-wide text-muted-foreground">Subject</Label>
            <Input
              id="broadcast-subject"
              className="mt-1.5"
              placeholder="Toolbox talk tomorrow at 7am"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="broadcast-message" className="text-xs uppercase tracking-wide text-muted-foreground">Message</Label>
            <Textarea
              id="broadcast-message"
              className="mt-1.5 min-h-28"
              placeholder="Write the message your team will receive…"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
          <Button onClick={send} disabled={sending} className="gap-2">
            {sending ? 'Sending…' : 'Send message'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}