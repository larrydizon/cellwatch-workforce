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

const PLANS = [
  { key: 'free', label: 'Free' },
  { key: 'starter', label: 'Starter' },
  { key: 'pro', label: 'Pro' },
  { key: 'enterprise', label: 'Enterprise' },
];

const EMPTY = { name: '', owner_email: '', plan: 'free', seat_limit: '' };

export default function CreateWorkspaceDialog({ open, onOpenChange, onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    if (!form.name.trim()) { toast.error('Enter a workspace name'); return; }
    setSaving(true);
    try {
      await base44.functions.invoke('ownerConsole', {
        action: 'create_workspace',
        name: form.name.trim(),
        owner_email: form.owner_email.trim(),
        plan: form.plan,
        seat_limit: form.seat_limit === '' ? undefined : Number(form.seat_limit),
      });
      toast.success(`${form.name.trim()} created`);
      onCreated();
      setForm(EMPTY);
      onOpenChange(false);
    } catch (error) {
      toast.error(error.response?.data?.error || error.message || 'Could not create this workspace');
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setForm(EMPTY); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New workspace</DialogTitle>
          <DialogDescription>
            Creates a company workspace with its starter forms. The owner email is linked when that person signs in.
          </DialogDescription>
        </DialogHeader>

        <div className="grid sm:grid-cols-2 gap-4 py-1">
          <div className="space-y-2 sm:col-span-2">
            <Label>Workspace name *</Label>
            <Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Acme Construction Ltd" autoFocus />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Owner email</Label>
            <Input type="email" value={form.owner_email} onChange={(e) => set('owner_email', e.target.value)} placeholder="owner@company.com" />
          </div>
          <div className="space-y-2">
            <Label>Plan</Label>
            <Select value={form.plan} onValueChange={(value) => set('plan', value)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PLANS.map((plan) => <SelectItem key={plan.key} value={plan.key}>{plan.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Seat limit</Label>
            <Input
              type="number"
              min="1"
              value={form.seat_limit}
              onChange={(e) => set('seat_limit', e.target.value)}
              placeholder="Plan default"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? 'Creating…' : 'Create workspace'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}