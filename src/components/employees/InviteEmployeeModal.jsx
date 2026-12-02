import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Check } from 'lucide-react';
import { POSITIONS } from '@/components/forms/IndustryTemplates';
import { listDirectoryMembers, upsertDirectoryRecord } from '@/lib/employeeDirectory';
import { logAudit } from '@/lib/auditLog';
import { runOrganizationCommand } from '@/lib/organizations';

const EMPTY = { full_name: '', email: '', user_level: '', phone: '', position: '', job_title: '' };

export default function InviteEmployeeModal({ open, onOpenChange, organizationId }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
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

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const inviteSent = result?.type === 'success';

  const handleInvite = async () => {
    const email = form.email.trim().toLowerCase();
    if (!email) {
      setResult({ type: 'error', message: 'Enter an email address before sending the invite.' });
      return;
    }
    setResult(null);
    setSending(true);
    try {
      // Seat limit is a hard block: the directory can never grow past the plan.
      const orgDoc = await base44.entities.Organization.get(organizationId);
      const seatLimit = orgDoc.seat_limit ?? null;
      const seatCount = await base44.entities.Employee.count({ organization_id: organizationId, is_active: { $ne: false } });
      const alreadyListed = await base44.entities.Employee.count({ organization_id: organizationId, email, is_active: { $ne: false } });
      if (seatLimit !== null && seatCount >= seatLimit && !alreadyListed) {
        setResult({ type: 'error', message: `All ${seatLimit} seats are in use. Upgrade your plan to add more employees.` });
        toast.error(`All ${seatLimit} seats are in use. Upgrade your plan to add more employees.`);
        setSending(false);
        return;
      }
      const me = await base44.auth.me().catch(() => null);

      const level = levels.find(l => l.value === form.user_level);
      const appRole = level?.is_admin ? 'admin' : 'user';
      const details = {
        phone: form.phone,
        position: form.position,
        job_title: form.job_title,
      };

      // Re-use an existing directory entry when an invitation is sent again.
      let existing = null;
      try {
        const users = await listDirectoryMembers();
        existing = users.find(u => u.email?.toLowerCase() === email) || null;
      } catch {
        existing = null;
      }

      // Add them to the team directory first, so they show up even if the invite cannot be sent
      await upsertDirectoryRecord(organizationId, email, {
        ...details,
        is_active: true,
        full_name: form.full_name || existing?.full_name || email,
        role: appRole,
        user_level: form.user_level,
      });

      // Record the invitation on the organization every time, so this person is
      // linked to this company when they sign in and is never asked to create one.
      const org = await base44.entities.Organization.get(organizationId);
      const pending = (org.pending_invites || []).filter(p => p.email?.toLowerCase() !== email);
      await runOrganizationCommand('update', { changes: {
        member_emails: [...new Set([...(org.member_emails || []), email])],
        pending_invites: [...pending, {
          email,
          full_name: form.full_name || existing?.full_name || '',
          role: appRole,
          user_level: form.user_level,
          ...details,
        is_active: true,
        }],
      } });

      // Send the login invite last and keep the real reason if it fails
      let inviteError = null;
      try {
        await base44.users.inviteUser(email, appRole);
      } catch (err) {
        inviteError = err?.response?.data?.message || err?.message || 'The invitation service rejected the request.';
      }

      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['org-seat-info', organizationId] });
      queryClient.invalidateQueries({ queryKey: ['org-seat-count', organizationId] });
      await logAudit(organizationId, {
        category: 'seats',
        action: 'employee_invited',
        detail: `${form.full_name || email} added to the team`,
        target: email,
        actor_email: me?.email,
        actor_name: me?.full_name,
        metadata: { role: appRole, user_level: form.user_level },
      });
      if (inviteError) {
        setResult({
          type: 'error',
          message: `${email} is on your team list, but the invitation email was not sent: ${inviteError}`,
        });
        toast.error(`Invitation email not sent to ${email}`);
      } else {
        setResult({ type: 'success', message: `Invitation email sent to ${email}.` });
        toast.success(`Invitation sent to ${email}`);
      }
    } catch (err) {
      const reason = err?.response?.data?.message || err?.message || 'Unknown error';
      setResult({ type: 'error', message: `Could not add this employee: ${reason}` });
      toast.error('Could not add this employee');
    }
    setSending(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) { setForm(EMPTY); setResult(null); } }}>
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

        <div className="grid sm:grid-cols-2 gap-4 py-2">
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
        </div>

        {result && (
          <div
            role="status"
            className={`rounded-md border px-3 py-2 text-sm ${
              result.type === 'error'
                ? 'border-destructive/40 bg-destructive/10 text-destructive'
                : 'border-success/40 bg-success/10 text-success'
            }`}
          >
            {result.message}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {inviteSent ? 'Done' : 'Cancel'}
          </Button>
          <Button
            onClick={handleInvite}
            disabled={sending || inviteSent || !form.email.trim()}
            className={inviteSent ? 'bg-success text-success-foreground hover:bg-success disabled:opacity-100' : undefined}
          >
            {sending ? 'Sending...' : inviteSent ? (
              <>
                <Check className="h-4 w-4" /> Sent
              </>
            ) : result?.type === 'error' ? 'Try Again' : 'Send Invite'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}