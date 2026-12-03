import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import WorkforceCalendar from '@/components/calendar/WorkforceCalendar';

// One person's calendar timesheet: their scheduled shifts, clock-ins and hours.
export default function EmployeeTimesheetModal({ open, onOpenChange, user, member }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{member?.name || 'Employee timesheet'}</DialogTitle>
        </DialogHeader>
        {member?.email ? (
          <WorkforceCalendar
            user={user}
            fixedMemberEmail={member.email}
            title={`${member.name} — calendar timesheet`}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}