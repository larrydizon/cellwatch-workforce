import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

const PLANS = ['free', 'starter', 'pro', 'enterprise'];

export default function WorkspaceDetailsForm({ tenant, onSaved }) {
  const [form, setForm] = useState({
    name: tenant?.name || '',
    owner_email: tenant?.owner_email || '',
    plan: tenant?.plan || 'free',
    seat_limit: tenant?.seat_limit === null || tenant?.seat_limit === undefined ? '' : String(tenant.seat_limit),
  });
  const [saving, setSaving] = useState(false);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    if (!form.name.trim()) { toast.error('Enter a workspace name'); return; }
    setSaving(true);
    try {
      await base44.functions.invoke('ownerConsole', {
        action: 'update_workspace',
        organization_id: tenant.id,
        changes: {
          name: form.name.trim(),
          owner_email: form.owner_email.trim(),
          plan: form.plan,
          seat_limit: form.seat_limit === '' ? null : Number(form.seat_limit),
        },
      });
      toast.success('Workspace details saved');
      onSaved();
    } catch (error) {
      toast.error(error.response?.data?.error || error.message || 'Could not save this workspace');
    }
    setSaving(false);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">Workspace details</p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="text-xs">Name</Label>
          <Input value={form.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="text-xs">Owner email</Label>
          <Input type="email" value={form.owner_email} onChange={(e) => set('owner_email', e.target.value)} placeholder="owner@company.com" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Plan</Label>
          <Select value={form.plan} onValueChange={(value) => set('plan', value)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {PLANS.map((plan) => (
                <SelectItem key={plan} value={plan} className="capitalize">{plan}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Seat limit</Label>
          <Input type="number" min="1" value={form.seat_limit} onChange={(e) => set('seat_limit', e.target.value)} />
        </div>
      </div>
      <Button size="sm" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save details'}</Button>
    </div>
  );
}