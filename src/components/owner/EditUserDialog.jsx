import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

const EMPTY = { full_name: '', organization_id: '', role: 'user', user_level: '', job_title: '' };

export default function EditUserDialog({ user, workspaces, onOpenChange, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) { setForm(EMPTY); return; }
    setForm({
      full_name: user.full_name || '',
      organization_id: user.organization_id || '',
      role: user.role || 'user',
      user_level: user.user_level || '',
      job_title: user.job_title || '',
    });
  }, [user]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      await base44.functions.invoke('ownerConsole', {
        action: 'update_user',
        user_id: user.id,
        changes: {
          full_name: form.full_name.trim(),
          organization_id: form.organization_id,
          role: form.role,
          user_level: form.user_level.trim(),
          job_title: form.job_title.trim(),
        },
      });
      toast.success(`${form.full_name.trim() || user.email} updated`);
      onSaved();
      onOpenChange(false);
    } catch (error) {
      toast.error(error.response?.data?.error || error.message || 'Could not update this user');
    }
    setSaving(false);
  };

  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{user?.full_name || 'User'}</DialogTitle>
          <DialogDescription>{user?.email}</DialogDescription>
        </DialogHeader>

        <div className="grid sm:grid-cols-2 gap-4 py-1">
          <div className="space-y-2 sm:col-span-2">
            <Label>Full name</Label>
            <Input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Workspace</Label>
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
            <Input value={form.job_title} onChange={(e) => set('job_title', e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}