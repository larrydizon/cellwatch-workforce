import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Settings2, ChevronRight, Archive } from 'lucide-react';
import { cn } from '@/lib/utils';

const statusStyles = {
  trial: 'bg-warning/10 text-warning',
  active: 'bg-success/10 text-success',
  past_due: 'bg-destructive/10 text-destructive',
  canceled: 'bg-muted text-muted-foreground',
};

function trialLabel(days) {
  if (days === null) return '—';
  if (days < 0) return `Expired ${Math.abs(days)}d ago`;
  if (days === 0) return 'Ends today';
  return `${days} days left`;
}

export default function TenantRow({ tenant, onManage, onView }) {
  return (
    <tr className="border-b border-border last:border-0 hover:bg-accent/40 transition-colors">
      <td className="px-4 py-3">
        <button type="button" onClick={() => onView(tenant)} className="group text-left">
          <span className="flex items-center gap-1.5 text-sm font-medium group-hover:text-primary transition-colors">
            {tenant.name}
            <ChevronRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
          </span>
          <span className="block text-xs text-muted-foreground">{tenant.owner_email || 'No owner on record'}</span>
        </button>
        {tenant.is_archived && (
          <Badge className="mt-1.5 gap-1 bg-muted text-muted-foreground">
            <Archive className="h-3 w-3" /> Archived
          </Badge>
        )}
      </td>
      <td className="px-4 py-3 text-sm capitalize">{tenant.plan}</td>
      <td className="px-4 py-3">
        <Badge className={cn('capitalize', statusStyles[tenant.plan_status] || '')}>{tenant.plan_status}</Badge>
      </td>
      <td className="px-4 py-3 text-sm">
        {tenant.plan_status === 'trial' ? (
          <span className={cn(tenant.trial_days_left !== null && tenant.trial_days_left < 0 && 'text-destructive')}>
            {trialLabel(tenant.trial_days_left)}
          </span>
        ) : tenant.cancel_at_period_end ? (
          <span className="text-warning">Ends at period end</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-sm">
        <span className={cn(tenant.seats_over && 'text-destructive font-medium')}>
          {tenant.seats_used}
          {tenant.seat_limit !== null ? ` / ${tenant.seat_limit}` : ' / unlimited'}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <Button variant="ghost" size="sm" className="gap-2" onClick={() => onManage(tenant)}>
          <Settings2 className="h-4 w-4" />
          Manage
        </Button>
      </td>
    </tr>
  );
}