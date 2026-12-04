import React, { useMemo } from 'react';
import { Clock } from 'lucide-react';
import TimesheetCard from './TimesheetCard';

function groupEntries(entries, groupBy) {
  const groups = new Map();

  entries.forEach((entry) => {
    const key = groupBy === 'employee'
      ? (entry.employee_email || entry.employee_name || 'unknown')
      : (entry.job_id || entry.job_title || 'no-job');
    const label = groupBy === 'employee'
      ? (entry.employee_name || entry.employee_email || 'Employee')
      : (entry.job_title || 'No job');
    if (!groups.has(key)) groups.set(key, { key, label, sample: entry, entries: [] });
    groups.get(key).entries.push(entry);
  });

  return [...groups.values()]
    .map((group) => {
      const hours = group.entries.reduce((sum, entry) => sum + (entry.total_hours || 0), 0);
      const approvedHours = group.entries
        .filter((entry) => entry.status === 'approved')
        .reduce((sum, entry) => sum + (entry.total_hours || 0), 0);
      const pending = group.entries.filter((entry) => entry.status === 'pending_approval').length;
      return {
        ...group,
        hours,
        approvedHours,
        pending,
        entries: [...group.entries].sort((a, b) => new Date(b.clock_in).getTime() - new Date(a.clock_in).getTime()),
      };
    })
    .sort((a, b) => b.hours - a.hours);
}

// The timesheet board: one column per employee or per job, every entry a card.
export default function TimesheetKanban({ entries = [], groupBy = 'employee', isAdmin, onApprove, onReject, onAdjust, onSelectEmployee, onSelectJob }) {
  const groups = useMemo(() => groupEntries(entries, groupBy), [entries, groupBy]);

  if (groups.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card py-12 text-center text-muted-foreground">
        <Clock className="mx-auto mb-3 h-10 w-10 opacity-30" />
        <p className="font-medium">No timesheets to show</p>
      </div>
    );
  }

  return (
    <div className="flex gap-4 overflow-x-auto pb-3">
      {groups.map((group) => (
        <div key={group.key} className="w-[280px] flex-shrink-0 rounded-xl border border-border bg-muted/30">
          <div className="border-b border-border px-3 py-3">
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => (groupBy === 'employee' ? onSelectEmployee(group.sample) : onSelectJob(group.sample))}
                className="min-w-0 truncate text-left text-sm font-semibold hover:underline"
              >
                {group.label}
              </button>
              <span className="flex-shrink-0 rounded-full bg-card px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                {group.entries.length}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {group.hours.toFixed(1)}h total · {group.approvedHours.toFixed(1)}h approved
              {group.pending > 0 ? ` · ${group.pending} to approve` : ''}
            </p>
          </div>

          <div className="max-h-[560px] space-y-2 overflow-y-auto p-2">
            {group.entries.map((entry) => (
              <TimesheetCard
                key={entry.id}
                entry={entry}
                groupBy={groupBy}
                isAdmin={isAdmin}
                onApprove={onApprove}
                onReject={onReject}
                onAdjust={onAdjust}
                onSelectEmployee={onSelectEmployee}
                onSelectJob={onSelectJob}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}