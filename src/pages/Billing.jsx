import React from 'react';
import { base44 } from '@/api/base44Client';
import { useOutletContext } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, LockKeyhole } from 'lucide-react';
import { PLANS } from '@/lib/plans';
import { useQuery } from '@tanstack/react-query';
import PlanCard from '@/components/billing/PlanCard';

const planLabels = { free: 'Free', starter: 'Starter', pro: 'Pro', enterprise: 'Enterprise' };
const statusColors = {
  trial: 'bg-warning/10 text-warning',
  active: 'bg-success/10 text-success',
  past_due: 'bg-destructive/10 text-destructive',
  canceled: 'bg-muted text-muted-foreground',
};

export default function Billing() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());

  const { data: org } = useQuery({
    queryKey: ['my-org', user?.organization_id],
    queryFn: () => base44.entities.Organization.get(user.organization_id),
    enabled: !!user?.organization_id,
  });

  const isOwner = Boolean(
    org?.owner_email && user?.email
    && org.owner_email.trim().toLowerCase() === user.email.trim().toLowerCase()
  );
  const periodEnd = org?.current_period_end ? new Date(org.current_period_end).toLocaleDateString() : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Billing & Plans</h1>
        <p className="text-muted-foreground text-sm mt-1">View your organization's subscription and included features</p>
      </div>

      {org && (
        <div className="bg-card rounded-xl border border-border p-5 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <p className="font-semibold">{org.name}</p>
            <p className="text-sm text-muted-foreground">
              {isOwner ? 'You own this organization' : `Owner: ${org.owner_email}`}
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Current plan</p>
              <p className="font-semibold">{planLabels[org.plan] || org.plan}</p>
            </div>
            <Badge className={statusColors[org.plan_status] || ''}>{org.plan_status}</Badge>

          </div>
        </div>
      )}

      {org?.cancel_at_period_end && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
          <p>
            Your subscription is cancelled and the workspace moves to the Free plan
            {periodEnd ? ` on ${periodEnd}` : ' when the paid period ends'}. Contact Cellwatch to change or restart the subscription.
          </p>
        </div>
      )}

      {org && (
        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm">
          <LockKeyhole className="h-4 w-4 mt-0.5 flex-shrink-0 text-muted-foreground" />
          <div>
            <p className="font-medium">Subscription access is managed by Cellwatch</p>
            <p className="text-muted-foreground">Company admins can use the features included in this plan. Plan, seat and module changes are controlled only from the Platform Console.</p>
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {PLANS.map(plan => {
          const isCurrent = org?.plan === plan.key;
          return (
            <PlanCard key={plan.key} plan={plan}>
              <div className={`w-full rounded-md border px-3 py-2 text-center text-sm font-medium ${isCurrent ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>
                {isCurrent ? 'Current plan' : 'Available by subscription'}
              </div>
            </PlanCard>
          );
        })}
      </div>

      {!org && (
        <p className="text-xs text-muted-foreground text-center">Loading your organization…</p>
      )}
      {org && (
        <p className="text-xs text-muted-foreground text-center">Contact Cellwatch if your company needs a different plan or module.</p>
      )}
    </div>
  );
}