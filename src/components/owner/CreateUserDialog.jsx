import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

const EMPTY = { full_name: '', email: '', organization_id: '', role: 'user', user_level: '', job_title: '' };

export default function CreateUserDialog({ open, onOpenChange, workspaces, onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    if (!form.email.trim()) { toast.error('Enter an email address'); return; }
    if (!form.organization_id) { toast.error('Choose a workspace'); return; }
    setSaving(true);
    try {
      await base44.functions.invoke('ownerConsole', {
        action: 'create_user',
        email: form.email.trim(),
        full_name: form.full_name.trim(),
        organization_id: form.organization_id,
        role: form.role,
        user_level: form.user_level.trim(),
        job_title: form.job_title.trim(),
      });
      // The login invite is sent by the owner's own admin account, exactly as it
      // is when an administrator adds someone from the employees screen.
      let sent = true;
      try {
        await base44.users.inviteUser(form.email.trim(), form.role);
      } catch {
        sent = false;
      }
      toast.success(sent
        ? `Invitation sent to ${form.email.trim()}`
        : `${form.email.trim()} added to the workspace — they can sign in with this email`);
      onCreated();
      setForm(EMPTY);
      onOpenChange(false);
    } catch (error) {
      toast.error(error.response?.data?.error || error.message || 'Could not add this user');
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setForm(EMPTY); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>
            Invites this person into the chosen workspace. They join it when they accept.
          </DialogDescription>
        </DialogHeader>

        <div className="grid sm:grid-cols-2 gap-4 py-1">
          <div className="space-y-2">
            <Label>Full name</Label>
            <Input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} placeholder="Jane Smith" />
          </div>
          <div className="space-y-2">
            <Label>Email address *</Label>
            <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="jane@company.com" />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Workspace *</Label>
            <Select value={form.organization_id} onValueChange={(value) => set('organization_id', value)}>
              <SelectTrigger><SelectValue placeholder="Choose a workspace" /></SelectTrigger>
              <SelectContent>
                {(workspaces || []).map((item) => (
                  <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>App role</Label>
            <Select value={form.role} onValueChange={(value) => set('role', value)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="user">User</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Access level</Label>
            <Input value={form.user_level} onChange={(e) => set('user_level', e.target.value)} placeholder="standard_user" />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Job title</Label>
            <Input value={form.job_title} onChange={(e) => set('job_title', e.target.value)} placeholder="Technician" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? 'Adding…' : 'Add user'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}