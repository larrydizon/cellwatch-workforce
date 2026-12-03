import React from 'react';
import moment from 'moment';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Check, Pencil, X } from 'lucide-react';

const approvable = new Set(['pending_approval', 'rejected', 'adjustment_requested']);

function statusLabel(status) {
  if (status === 'approved') return 'Approved';
  if (status === 'active') return 'In progress';
  if (status === 'rejected') return 'Denied — needs approval';
  return 'Needs approval';
}

export default function PayrollApprovalQueue({ entries, busyId, onApprove, onDeny, onEdit }) {
  if (!entries.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No time entries in this pay period.</p>;
  }

  return (
    <div className="divide-y divide-border">
      {entries.map(entry => {
        const needsApproval = approvable.has(entry.status);
        return (
          <div key={entry.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{entry.employee_name || entry.employee_email}</p>
              <p className="text-xs text-muted-foreground">
                {moment(entry.clock_in).format('ddd D MMM')} · {entry.job_title || 'No job assigned'} · {Number(entry.total_hours || 0).toFixed(2)} h
              </p>
            </div>
            <Badge variant={entry.status === 'approved' ? 'default' : 'outline'} className="w-fit">
              {statusLabel(entry.status)}
            </Badge>
            {entry.status !== 'active' && (
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" onClick={() => onEdit(entry)}>
                  <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                </Button>
                {needsApproval && (
                  <>
                    <Button size="sm" onClick={() => onApprove(entry)} disabled={busyId === entry.id}>
                      <Check className="mr-1 h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => onDeny(entry)} disabled={busyId === entry.id}>
                      <X className="mr-1 h-3.5 w-3.5" /> Deny
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
