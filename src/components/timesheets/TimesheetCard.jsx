import React from 'react';
import moment from 'moment';
import { Check, X, Pencil } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const statusBadge = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
  pending_approval: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  adjustment_requested: 'bg-violet-50 text-violet-700 border-violet-200',
};

// One time entry on the board. The headline is the job when the board is
// grouped by employee, and the person when it is grouped by job — tapping it
// opens that job's time or that person's calendar timesheet.
export default function TimesheetCard({ entry, groupBy = 'employee', isAdmin, onApprove, onReject, onAdjust, onSelectEmployee, onSelectJob }) {
  const employeeName = entry.employee_name || entry.employee_email || 'Employee';
  const jobTitle = entry.job_title || 'No job';
  const pending = entry.status === 'pending_approval';

  return (
    <div className="space-y-2 rounded-lg border border-border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => (groupBy === 'employee' ? onSelectJob(entry) : onSelectEmployee(entry))}
          className="min-w-0 truncate text-left text-sm font-medium hover:underline"
        >
          {groupBy === 'employee' ? jobTitle : employeeName}
        </button>
        <span className="flex-shrink-0 text-sm font-bold">{entry.total_hours ? `${entry.total_hours}h` : '—'}</span>
      </div>

      <p className="truncate text-[11px] text-muted-foreground">
        {groupBy === 'employee' ? employeeName : jobTitle}
      </p>

      <p className="text-[11px] text-muted-foreground">
        {moment(entry.clock_in).format('ddd D MMM')} · {moment(entry.clock_in).format('h:mma')} – {entry.clock_out ? moment(entry.clock_out).format('h:mma') : 'now'}
      </p>

      <div className="flex items-center justify-between gap-2">
        <Badge variant="outline" className={`text-[10px] ${statusBadge[entry.status] || ''}`}>
          {entry.status?.replace(/_/g, ' ')}
        </Badge>
        {isAdmin && pending && (
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" title="Adjust hours" onClick={() => onAdjust(entry)}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 text-success hover:bg-success/10" title="Approve" onClick={() => onApprove(entry.id)}>
              <Check className="h-3.5 w-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:bg-destructive/10" title="Reject" onClick={() => onReject(entry.id)}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}