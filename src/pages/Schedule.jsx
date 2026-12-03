import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useOutletContext } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import WorkforceCalendar from '@/components/calendar/WorkforceCalendar';
import { listDirectoryMembers } from '@/lib/employeeDirectory';

export default function Schedule() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());
  const isManager = ['admin', 'operations_manager', 'supervisor'].includes(user?.role);

  const { data: members = [] } = useQuery({
    queryKey: ['calendar-members'],
    queryFn: listDirectoryMembers,
    enabled: isManager,
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ['calendar-jobs'],
    queryFn: async () => {
      const page = await base44.entities.Job.list({ sort: '-created_date', limit: 200 });
      return Array.isArray(page) ? page : page.items || [];
    },
    enabled: isManager,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Workforce Calendar</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Scheduled shifts and clock-ins by day. Pick a day to see the hours on each job.
        </p>
      </div>

      <WorkforceCalendar
        user={user}
        members={members}
        jobs={jobs}
        title={isManager ? 'Workforce Calendar' : 'My Calendar'}
        fixedMemberEmail={isManager ? '' : user?.email}
      />
    </div>
  );
}