import React, { useEffect, useState } from 'react';
import moment from 'moment';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const emptyForm = { assigned_to: '', job_id: '', title: '', start: '07:00', end: '15:30' };

// Puts a shift on the roster for the selected day, straight from the calendar.
export default function AssignShiftModal({ open, onOpenChange, date, members = [], jobs = [], organizationId }) {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (open) setForm(emptyForm);
  }, [open, date]);

  const dayKey = (date || moment()).format('YYYY-MM-DD');
  const member = members.find((m) => m.email === form.assigned_to);
  const job = jobs.find((j) => j.id === form.job_id);

  const chooseJob = (jobId) => {
    const picked = jobs.find((j) => j.id === jobId);
    setForm((current) => ({
      ...current,
      job_id: jobId,
      title: picked?.title || current.title,
    }));
  };

  const save = async () => {
    if (!form.assigned_to) {
      toast.error('Choose who is working');
      return;
    }
    const startAt = moment(`${dayKey}T${form.start}`);
    const endAt = moment(`${dayKey}T${form.end}`);
    if (!startAt.isValid() || !endAt.isValid() || !endAt.isAfter(startAt)) {
      toast.error('The end time must be after the start time');
      return;
    }

    setSaving(true);
    try {
      await base44.entities.Shift.create({
        organization_id: organizationId,
        title: form.title.trim() || job?.title || 'Shift',
        job_id: job?.id,
        job_title: job?.title,
        assigned_to: member?.email,
        assigned_name: member?.full_name || member?.email,
        start_time: startAt.toISOString(),
        end_time: endAt.toISOString(),
        site_address: job?.site_address || '',
        client_name: job?.client_name || '',
        status: 'scheduled',
      });
      await queryClient.invalidateQueries({ queryKey: ['workforce-calendar'] });
      toast.success(`Shift added for ${member?.full_name || member?.email}`);
      onOpenChange(false);
    } catch (error) {
      toast.error(error?.message || 'Could not add the shift');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Assign schedule — {moment(dayKey).format('ddd, D MMMM')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Employee *</Label>
            <Select value={form.assigned_to} onValueChange={(value) => setForm({ ...form, assigned_to: value })}>
              <SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.email} value={m.email}>{m.full_name || m.email}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Job</Label>
            <Select value={form.job_id} onValueChange={chooseJob}>
              <SelectTrigger><SelectValue placeholder="Optional — link a job" /></SelectTrigger>
              <SelectContent>
                {jobs.map((j) => (
                  <SelectItem key={j.id} value={j.id}>
                    {j.job_number ? `${j.job_number} · ` : ''}{j.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Shift title *</Label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Fibre install — Queen St"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Start</Label>
              <Input type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>End</Label>
              <Input type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.assigned_to}>
            {saving ? 'Saving…' : 'Add to roster'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}