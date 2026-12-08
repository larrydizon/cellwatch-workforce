import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';

export default function AssignFormModal({ open, onOpenChange, user }) {
  const queryClient = useQueryClient();
  const [formId, setFormId] = useState('');
  const [jobId, setJobId] = useState('any');
  const [selectedEmails, setSelectedEmails] = useState([]);
  const [assignToJob, setAssignToJob] = useState(false);
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  const { data: forms = [] } = useQuery({
    queryKey: ['form-templates'],
    queryFn: () => base44.entities.FormTemplate.filter({ is_active: true }, 'title', 200),
    enabled: open,
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ['form-assignment-jobs', user?.organization_id],
    queryFn: () => base44.entities.Job.filter({ organization_id: user.organization_id }, '-created_date', 500),
    enabled: open && !!user?.organization_id,
  });

  // Read the team directory so employees who have been added but not signed in yet are listed too
  const { data: orgUsers = [] } = useQuery({
    queryKey: ['employees', user?.organization_id],
    queryFn: () => base44.entities.Employee.filter({ organization_id: user.organization_id }, 'full_name', 500),
    enabled: open && !!user?.organization_id,
  });

  useEffect(() => {
    if (open) { setFormId(''); setJobId('any'); setSelectedEmails([]); setAssignToJob(false); setDueDate(''); setNotes(''); }
  }, [open]);

  const assignMutation = useMutation({
    mutationFn: async () => {
      const form = forms.find(item => item.id === formId);
      const job = form?.form_type === 'prestart' && jobId !== 'any'
        ? jobs.find(item => item.id === jobId)
        : null;
      const base = {
        organization_id: user.organization_id,
        form_template_id: form.id,
        form_title: form.title,
        form_type: form.form_type,
        job_id: job?.id || undefined,
        job_title: job?.title || undefined,
        due_date: dueDate || undefined,
        status: 'pending',
        assigned_by: user.email,
        assigned_at: new Date().toISOString(),
        notes: notes || undefined,
      };
      const assignments = assignToJob
        ? [{ ...base, assignment_scope: 'job', employee_name: 'Entire job crew' }]
        : selectedEmails.map(email => {
            const employee = orgUsers.find(item => item.email === email);
            return { ...base, assignment_scope: 'employee', employee_email: email, employee_name: employee?.full_name || email };
          });
      const targetEmails = assignToJob
        ? orgUsers.filter(employee => (job?.assigned_workers || []).some(
            email => email.toLowerCase() === employee.email.toLowerCase())).map(employee => employee.email)
        : selectedEmails;
      await base44.entities.FormAssignment.bulkCreate(assignments);
      if (targetEmails.length) {
        await base44.entities.Notification.bulkCreate(targetEmails.map(email => ({
          organization_id: user.organization_id,
          recipient_email: email,
          title: 'New form assigned',
          message: `"${form.title}" is required${job ? ` for ${job.title}` : ''}${assignToJob ? ' before each daily clock-in' : ''}${dueDate ? ` due ${dueDate}` : ''}.`,
          type: 'task_assigned',
          link: '/time-clock',
        })));
      }
      return { count: targetEmails.length, jobScope: assignToJob };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['form-assignments'] });
      queryClient.invalidateQueries({ queryKey: ['my-assignments'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success(result.jobScope
        ? `Daily pre-start assigned to ${result.count} job crew member(s)`
        : `Form assigned to ${result.count} employee(s)`);
      onOpenChange(false);
    },
  });

  const handleAssign = () => {
    if (!formId) { toast.error('Select a form'); return; }
    const form = forms.find(item => item.id === formId);
    const job = jobs.find(item => item.id === jobId);
    if (assignToJob && (!job || form?.form_type !== 'prestart')) {
      toast.error('Select a specific job for the daily crew pre-start');
      return;
    }
    if (!assignToJob && selectedEmails.length === 0) { toast.error('Select at least one employee'); return; }
    if (form?.form_type === 'prestart' && job && !assignToJob && selectedEmails.some(email =>
      !(job.assigned_workers || []).some(worker => worker.toLowerCase() === email.toLowerCase()))) {
      toast.error('Pre-start forms can only be assigned to employees assigned to that job');
      return;
    }
    assignMutation.mutate();
  };

  const toggleEmail = (email) => {
    setSelectedEmails(prev => prev.includes(email) ? prev.filter(e => e !== email) : [...prev, email]);
  };

  const selectedForm = forms.find(item => item.id === formId);
  const selectedJob = jobs.find(item => item.id === jobId);
  const eligibleUsers = selectedForm?.form_type === 'prestart' && selectedJob
    ? orgUsers.filter(employee => (selectedJob.assigned_workers || []).some(
      email => email.toLowerCase() === employee.email.toLowerCase()))
    : orgUsers;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Assign Form</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Form *</Label>
            <Select value={formId} onValueChange={(value) => { setFormId(value); setJobId('any'); setSelectedEmails([]); setAssignToJob(false); }}>
              <SelectTrigger><SelectValue placeholder="Select a form..." /></SelectTrigger>
              <SelectContent>
                {forms.map(f => <SelectItem key={f.id} value={f.id}>{f.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {selectedForm?.form_type === 'prestart' && (
            <div className="space-y-1.5">
              <Label>Work this pre-start applies to</Label>
              <Select value={jobId} onValueChange={(value) => { setJobId(value); setSelectedEmails([]); setAssignToJob(false); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any job assigned to the employee</SelectItem>
                  {jobs.map(job => <SelectItem key={job.id} value={job.id}>{job.title}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">A specific job only lists employees assigned to that work.</p>
            </div>
          )}

          {selectedForm?.form_type === 'prestart' && selectedJob && (
            <label className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-3 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 rounded"
                checked={assignToJob}
                onChange={(event) => { setAssignToJob(event.target.checked); setSelectedEmails([]); }}
              />
              <span>
                <span className="block text-sm font-medium">Require daily for the entire job crew</span>
                <span className="block text-xs text-muted-foreground mt-0.5">
                  Every employee assigned to this job must complete this pre-start before clocking in each day.
                </span>
              </span>
            </label>
          )}

          <div className="space-y-1.5">
            <Label>Due Date (optional deadline)</Label>
            <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
          </div>

          {assignToJob ? (
            <div className="rounded-lg border border-success/20 bg-success/5 p-3">
              <p className="text-sm font-medium">Entire assigned crew</p>
              <p className="text-xs text-muted-foreground mt-1">
                {eligibleUsers.length} current crew member{eligibleUsers.length === 1 ? '' : 's'}; future employees added to this job are included automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Assign to *</Label>
                <div className="flex gap-2">
                  <button onClick={() => setSelectedEmails(eligibleUsers.map(u => u.email))} className="text-xs text-primary hover:underline">Select all</button>
                  <button onClick={() => setSelectedEmails([])} className="text-xs text-muted-foreground hover:underline">Clear</button>
                </div>
              </div>
              <div className="border border-border rounded-lg max-h-52 overflow-y-auto divide-y divide-border">
                {eligibleUsers.map(u => (
                  <label key={u.id} className="flex items-center gap-2 p-2.5 cursor-pointer hover:bg-muted/50">
                    <input type="checkbox" checked={selectedEmails.includes(u.email)} onChange={() => toggleEmail(u.email)} className="rounded" />
                    <span className="text-sm">{u.full_name || u.email}</span>
                    <span className="text-xs text-muted-foreground ml-auto">{u.role || ''}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{selectedEmails.length} selected</p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Notes (optional)</Label>
            <Textarea className="h-16" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Instructions for employees..." />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleAssign} disabled={assignMutation.isPending}>
            {assignMutation.isPending ? 'Assigning...' : 'Assign Form'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}