import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { POSITIONS } from '@/components/forms/IndustryTemplates';
import { readApiError } from '@/lib/apiError';

const EMPTY = { full_name: '', email: '', user_level: '', phone: '', position: '', job_title: '' };

export default function InviteEmployeeModal({ open, onOpenChange, organizationId, onInvited = undefined }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const [result, setResult] = useState(null); // { type: 'error', message } kept on screen until retried

  const { data: levels = [] } = useQuery({
    queryKey: ['user-levels', organizationId],
    queryFn: () => base44.entities.UserLevel.filter({ organization_id: organizationId }, 'created_date', 100),
    enabled: !!organizationId && open,
  });

  const { data: seatInfo } = useQuery({
    queryKey: ['org-seat-info', organizationId],
    queryFn: async () => {
      const org = await base44.entities.Organization.get(organizationId);
      const used = await base44.entities.Employee.count({ organization_id: organizationId, is_active: { $ne: false } });
      return { limit: org.seat_limit ?? null, used };
    },
    enabled: !!organizationId && open,
  });

  // Default new employees to a standard (non-admin) level
  useEffect(() => {
    if (!open || form.user_level || levels.length === 0) return;
    const fallback = levels.find(l => l.value === 'standard_user')
      || levels.find(l => !l.is_admin)
      || levels[0];
    setForm(f => ({ ...f, user_level: fallback.value }));
  }, [open, levels, form.user_level]);

  const set = (key, value) => { setForm(f => ({ ...f, [key]: value })); setResult(null); };
  const close = () => { onOpenChange(false); setForm(EMPTY); setResult(null); };

  const handleInvite = async () => {
    if (inFlight.current) return;
    const email = form.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setResult({ type: 'error', message: 'Enter a valid email address before sending the invite.' });
      return;
    }
    setResult(null);
    setSending(true);
    inFlight.current = true;
    let timeoutId;
    try {
      const level = levels.find(l => l.value === form.user_level);
      const appRole = level?.is_admin ? 'admin' : 'user';
      const details = {
        phone: form.phone,
        position: form.position,
        job_title: form.job_title,
      };

      // The server records the invitation on the organization and sends the
      // platform invite, so one call decides the outcome.
      let inviteResult = {};
      try {
        const response = await Promise.race([base44.functions.invoke('employeeCommand', {
          action: 'invite',
          email,
          role: appRole,
          full_name: form.full_name,
          user_level: form.user_level,
          ...details,
        }), new Promise((_, reject) => { timeoutId = setTimeout(() => reject(new Error('No response after 45 seconds. The invitation may still be processing. Refresh Employees to check the invite status before sending again.')), 45000); })]);
        inviteResult = response?.data ?? response ?? {};
      } catch (err) {
        inviteResult = {
          sent: false,
          error: readApiError(err, 'No confirmation was received. Check with the recipient before retrying.'),
        };
      }

      if (inviteResult.entry?.id) {
        queryClient.setQueryData(['employees', organizationId], (old = []) => {
          const rows = Array.isArray(old) ? old : [];
          return [...rows.filter(e => e.id !== inviteResult.entry.id), inviteResult.entry];
        });
      }
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['org-seat-info', organizationId] });
      queryClient.invalidateQueries({ queryKey: ['org-seat-count', organizationId] });

      if (inviteResult.sent === true) {
        const message = 'Invite sent to ' + email + '. They now appear in Employees. Ask them to check their inbox and spam folder.';
        toast.success(message, {duration: 10000});
        onInvited?.({email, message, warning: inviteResult.warning || ''});
        close();
      } else {
        setResult({
          type: 'error',
          message: `${inviteResult.directory_saved ? 'Employee saved. Invitation could not be sent: ' : 'Invitation was not confirmed: '}${inviteResult.error || 'No delivery confirmation was returned.'}`,
        });
        toast.error(inviteResult.error || 'Invitation was not confirmed. Check the error shown in this window.', {duration: 10000});
      }
    } catch (err) {
      setResult({ type: 'error', message: `Could not add this employee: ${readApiError(err)}` });
      toast.error(readApiError(err), {duration: 10000});
    }
    clearTimeout(timeoutId);
    setSending(false);
    inFlight.current = false;
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!sending) { if (!v) close(); else onOpenChange(true); } }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add Employee</DialogTitle>
          <DialogDescription>
            Enter their details and we'll send the login invite.
            {seatInfo?.limit != null && (
              <span className="block mt-1 font-mono text-xs">
                {seatInfo.used}/{seatInfo.limit} seats used
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        {sending && <p role="status" aria-live="polite" className="rounded-md border p-3 text-sm">Sending invitation… Please wait for confirmation.</p>}
        {result && (
          <div
            role={result.type === 'error' ? 'alert' : 'status'}
            className={`rounded-md border px-3 py-2 text-sm ${
              result.type === 'error'
                ? 'border-destructive/40 bg-destructive/10 text-destructive'
                : 'border-success/40 bg-success/10 text-success'
            }`}
          >
            {result.message}
          </div>
        )}


        <fieldset disabled={sending} className="grid sm:grid-cols-2 gap-4 py-2">
          <div className="space-y-2">
            <Label>Full Name</Label>
            <Input value={form.full_name} onChange={e => set('full_name', e.target.value)} placeholder="Jane Smith" />
          </div>
          <div className="space-y-2">
            <Label>Email Address *</Label>
            <Input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="employee@email.com" />
          </div>
          <div className="space-y-2">
            <Label>User Level</Label>
            <Select value={form.user_level || ' '} onValueChange={v => set('user_level', v === ' ' ? '' : v)}>
              <SelectTrigger><SelectValue placeholder="Select level..." /></SelectTrigger>
              <SelectContent>
                {levels.map(l => (
                  <SelectItem key={l.id} value={l.value}>
                    {l.is_admin ? `${l.label} (Admin)` : l.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Phone</Label>
            <Input value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="+64 21 000 0000" />
          </div>
          <div className="space-y-2">
            <Label>Position</Label>
            <Select value={form.position || ' '} onValueChange={v => set('position', v === ' ' ? '' : v)}>
              <SelectTrigger><SelectValue placeholder="Select position..." /></SelectTrigger>
              <SelectContent>
                <SelectItem value=" ">Not specified</SelectItem>
                {POSITIONS.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Job Title</Label>
            <Input value={form.job_title} onChange={e => set('job_title', e.target.value)} placeholder="e.g. Senior Technician" />
          </div>
        </fieldset>


        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={sending}>
            Cancel
          </Button>
          <Button
            onClick={handleInvite}
            disabled={sending || !form.email.trim()}
          >
            {sending ? 'Sending invitation…' : result?.type === 'error' ? 'Try Again' : 'Send Invite'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}