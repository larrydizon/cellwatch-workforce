import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Play, LogOut, UserCog } from 'lucide-react';
import moment from 'moment';
import { toast } from 'sonner';
import { runTimeEntryCommand } from '@/lib/timeEntries';
import { listDirectoryMembers } from '@/lib/employeeDirectory';
import { useOutletContext } from 'react-router-dom';
import { readAll } from '@/lib/readAll';
import useOrganization from '@/hooks/useOrganization';

function currentLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null)
    );
  });
}

export default function AdminClockPanel() {
  const queryClient = useQueryClient();
  const { user } = /** @type {{user: any}} */ (useOutletContext());
  const orgState = useOrganization(user);
  const gpsRequired = !!orgState.settings.capture_gps;
  const [jobPickerOpen, setJobPickerOpen] = useState(false);
  const [employeeEmail, setEmployeeEmail] = useState('');
  const [jobId, setJobId] = useState('');

  const { data: employees = [] } = useQuery({
    queryKey: ['admin-clock-employees'],
    queryFn: listDirectoryMembers,
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ['admin-clock-jobs', user?.organization_id],
    queryFn: () => readAll(base44.entities.Job, { organization_id: user.organization_id }, '-created_date'),
    enabled: !!user?.organization_id,
  });

  const employee = employees.find(e => e.email === employeeEmail) || null;
  const employeeName = employee?.full_name || employee?.email || '';

  const { data: activeEntry } = useQuery({
    queryKey: ['admin-clock-active', employeeEmail],
    queryFn: async () => {
      const entries = await base44.entities.TimeEntry.filter(
        { employee_email: employeeEmail, status: 'active' }, '-created_date', 1
      );
      return entries[0] || null;
    },
    enabled: !!employeeEmail,
  });

  const employeeJobs = jobs;
  const isAssignedJob = (job) => (job.assigned_workers || []).some(
    email => String(email).toLowerCase() === employeeEmail.toLowerCase()
  );

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-clock-active', employeeEmail] });
    queryClient.invalidateQueries({ queryKey: ['active-time-entry'] });
    queryClient.invalidateQueries({ queryKey: ['today-entries'] });
  };

  const clockInMutation = useMutation({
    mutationFn: async () => {
      if (gpsRequired) {
        throw new Error('GPS enforcement is on. The employee must clock in from their own device.');
      }
      if (!employeeJobs.some(job => job.id === jobId)) {
        setJobPickerOpen(true);
        throw new Error('Select a job before clocking in this employee');
      }
      const loc = await currentLocation();
      return runTimeEntryCommand('admin_clock_in', {
        employee_email: employee.email,
        employee_name: employee.full_name,
        job_id: jobId || undefined,
        clock_in_lat: loc?.lat,
        clock_in_lng: loc?.lng,
      });
    },
    onSuccess: () => {
      refresh();
      toast.success(`${employeeName} clocked in`);
    },
    onError: (error) => toast.error(error.message || 'Could not clock in. Please try again.'),
  });

  const clockOutMutation = useMutation({
    mutationFn: async () => {
      const loc = await currentLocation();
      return runTimeEntryCommand('admin_clock_out', {
        entry_id: activeEntry.id,
        clock_out_lat: loc?.lat,
        clock_out_lng: loc?.lng,
      });
    },
    onSuccess: () => {
      refresh();
      toast.success(`${employeeName} clocked out`);
    },
  });

  return (
    <div className="bg-card rounded-2xl border border-border p-5 space-y-4">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
          <UserCog className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h3 className="font-semibold text-sm">Clock in for an employee</h3>
          <p className="text-xs text-muted-foreground">
            {gpsRequired ? 'Unavailable while GPS enforcement is on' : 'For crew without a phone or signal on site'}
          </p>
        </div>
      </div>

      {gpsRequired && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Every employee must clock in from their own device so Cellwatch can verify their GPS location.
        </div>
      )}

      <div className="space-y-2">
        <Label>Employee</Label>
        <Select
          value={employeeEmail || ' '}
          onValueChange={(v) => {
            setEmployeeEmail(v === ' ' ? '' : v);
            setJobId('');
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder="Choose an employee..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value=" ">Select employee</SelectItem>
            {employees.map(e => (
              <SelectItem key={e.id} value={e.email}>{e.full_name || e.email}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {employee && (
        <>
          {activeEntry ? (
            <div className="rounded-lg bg-success/5 border border-success/20 p-3 text-sm">
              Clocked in {moment(activeEntry.clock_in).format('h:mm A')}
              {activeEntry.job_title ? ` · ${activeEntry.job_title}` : ''}
            </div>
          ) : (
            <div className="space-y-2">
              <Label>Job *</Label>
              <Select value={jobId || undefined} onValueChange={(v) => setJobId(v === ' ' ? '' : v)} open={jobPickerOpen} onOpenChange={setJobPickerOpen}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a job..." />
                </SelectTrigger>
                <SelectContent>
                  {employeeJobs.map(job => (
                    <SelectItem key={job.id} value={job.id} className={isAssignedJob(job) ? 'bg-success/15 text-success font-semibold focus:bg-success/25 focus:text-success' : ''}>{job.job_number} – {job.title}{isAssignedJob(job) ? ' · Assigned to this employee' : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {employeeJobs.length === 0 && (
                <p className="text-xs text-muted-foreground">No jobs have been created yet.</p>
              )}
            </div>
          )}

          {activeEntry ? (
            <Button
              onClick={() => clockOutMutation.mutate()}
              disabled={clockOutMutation.isPending}
              className="w-full h-12 gap-2 rounded-xl bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              <LogOut className="h-5 w-5" /> Clock out {employeeName}
            </Button>
          ) : (
            <Button
              onClick={() => clockInMutation.mutate()}
              disabled={clockInMutation.isPending || gpsRequired}
              className="w-full h-12 gap-2 rounded-xl bg-success hover:bg-success/90 text-success-foreground"
            >
              <Play className="h-5 w-5" /> {gpsRequired ? 'Employee GPS required' : `Clock in ${employeeName}`}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
