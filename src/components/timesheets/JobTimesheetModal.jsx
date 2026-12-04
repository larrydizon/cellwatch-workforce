import React, { useMemo } from 'react';
import moment from 'moment';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const statusBadge = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
  pending_approval: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  adjustment_requested: 'bg-violet-50 text-violet-700 border-violet-200',
};

// Every hour booked against one job, split by the person who worked it.
export default function JobTimesheetModal({ open, onOpenChange, job, entries = [], onSelectEmployee }) {
  const groups = useMemo(() => {
    if (!job) return [];
    const relevant = entries.filter((entry) => (
      job.id ? entry.job_id === job.id : (entry.job_title || '') === job.title
    ));
    const byEmployee = new Map();
    relevant.forEach((entry) => {
      const key = entry.employee_email || entry.employee_name || 'unknown';
      if (!byEmployee.has(key)) {
        byEmployee.set(key, {
          key,
          name: entry.employee_name || entry.employee_email,
          email: entry.employee_email,
          entries: [],
        });
      }
      byEmployee.get(key).entries.push(entry);
    });
    return [...byEmployee.values()]
      .map((group) => ({
        ...group,
        hours: group.entries.reduce((sum, entry) => sum + (entry.total_hours || 0), 0),
        entries: [...group.entries].sort((a, b) => new Date(b.clock_in).getTime() - new Date(a.clock_in).getTime()),
      }))
      .sort((a, b) => b.hours - a.hours);
  }, [entries, job]);

  const totalHours = groups.reduce((sum, group) => sum + group.hours, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{job?.title || 'Job time'}</DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          {totalHours.toFixed(1)}h across {groups.length} {groups.length === 1 ? 'person' : 'people'}
        </p>

        <div className="space-y-4">
          {groups.length === 0 && <p className="text-sm text-muted-foreground">No time booked on this job.</p>}
          {groups.map((group) => (
            <div key={group.key} className="rounded-xl border border-border">
              <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onSelectEmployee({ email: group.email, name: group.name })}
                  className="text-sm font-semibold hover:underline"
                >
                  {group.name}
                </button>
                <span className="text-sm font-bold">{group.hours.toFixed(1)}h</span>
              </div>
              <div className="divide-y divide-border">
                {group.entries.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium">{moment(entry.clock_in).format('ddd D MMM YYYY')}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {moment(entry.clock_in).format('h:mma')} – {entry.clock_out ? moment(entry.clock_out).format('h:mma') : 'now'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold">{entry.total_hours ? `${entry.total_hours}h` : '—'}</span>
                      <Badge variant="outline" className={`text-[10px] ${statusBadge[entry.status] || ''}`}>
                        {entry.status?.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}