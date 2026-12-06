import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Briefcase, Users, CreditCard, Clock, Archive, Building2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import WorkspaceDetailsForm from '@/components/owner/WorkspaceDetailsForm';
import WorkspaceModuleAccess from '@/components/owner/WorkspaceModuleAccess';

const money = (amount, currency, interval) => {
  if (amount === null || amount === undefined) return '—';
  const value = (amount / 100).toFixed(2);
  return `${currency?.toUpperCase() || ''} ${value}${interval ? ` / ${interval}` : ''}`.trim();
};

const day = (value) => (value ? new Date(value).toLocaleDateString() : '—');

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 border-b border-border/60 last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm text-right break-words">{value || '—'}</span>
    </div>
  );
}

function Section({ icon: Icon, title, children }) {
  return (
    <div className="rounded-lg border border-border bg-background/40 p-4">
      <div className="flex items-center gap-2 mb-2">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-medium">{title}</p>
      </div>
      {children}
    </div>
  );
}

export default function WorkspaceDetailDialog({ tenant, onOpenChange, onChanged }) {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['owner-workspace', tenant?.id],
    queryFn: async () => {
      const response = await base44.functions.invoke('ownerConsole', {
        action: 'workspace_detail',
        organization_id: tenant.id,
      });
      return response.data;
    },
    enabled: !!tenant?.id,
    retry: false,
  });

  const workspace = data?.workspace;
  const subscription = data?.subscription;
  const handleSaved = async () => {
    await refetch();
    onChanged?.();
  };

  return (
    <Dialog open={!!tenant} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 flex-wrap">
            <DialogTitle>{tenant?.name}</DialogTitle>
            {workspace?.is_archived && (
              <Badge className="gap-1 bg-muted text-muted-foreground"><Archive className="h-3 w-3" />Archived</Badge>
            )}
            <Badge className="capitalize">{workspace?.plan_status || tenant?.plan_status}</Badge>
          </div>
          <DialogDescription>{tenant?.owner_email || 'No owner on record'}</DialogDescription>
        </DialogHeader>

        {isLoading && <p className="py-8 text-center text-sm text-muted-foreground">Loading workspace…</p>}

        {workspace && (
          <Tabs defaultValue="details">
            <TabsList className="grid grid-cols-4 w-full">
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="subscription">Subscription</TabsTrigger>
              <TabsTrigger value="jobs">Jobs</TabsTrigger>
              <TabsTrigger value="people">People</TabsTrigger>
            </TabsList>

            <TabsContent value="details" className="space-y-3 pt-3">
              <Section icon={Building2} title="Company">
                <Row label="Display name" value={workspace.name} />
                <Row label="Legal name" value={workspace.legal_name} />
                <Row label="Business ID" value={workspace.business_id} />
                <Row label="Industry" value={workspace.industry} />
                <Row label="Phone" value={workspace.phone} />
                <Row label="Email" value={workspace.email} />
                <Row label="Website" value={workspace.website} />
                <Row label="Address" value={workspace.address} />
                <Row label="Timezone" value={workspace.timezone} />
                <Row label="Description" value={workspace.description} />
              </Section>
              <div className="grid sm:grid-cols-3 gap-3">
                <Section icon={Briefcase} title="Jobs">
                  <p className="text-2xl font-semibold">{data.jobs.total}</p>
                  <p className="text-xs text-muted-foreground">total jobs</p>
                </Section>
                <Section icon={Clock} title="Hours logged">
                  <p className="text-2xl font-semibold">{data.shifts.total_hours}</p>
                  <p className="text-xs text-muted-foreground">all time</p>
                </Section>
                <Section icon={Users} title="People">
                  <p className="text-2xl font-semibold">{data.people.total}</p>
                  <p className="text-xs text-muted-foreground">{data.people.invited} invited</p>
                </Section>
              </div>
              <Section icon={Archive} title="Lifecycle">
                <Row label="Created" value={day(workspace.created_date)} />
                <Row label="Archived" value={workspace.is_archived ? `${day(workspace.archived_at)} by ${workspace.archived_by || 'owner'}` : 'No'} />
                <Row label="Forms" value={data.counts.forms} />
                <Row label="Pending leave" value={data.counts.pending_leave} />
              </Section>
            </TabsContent>

            <TabsContent value="subscription" className="space-y-3 pt-3">
              <Section icon={CreditCard} title="Plan">
                <Row label="Plan" value={workspace.plan} />
                <Row label="Status" value={workspace.plan_status} />
                <Row label="Seats" value={`${workspace.seats_used} of ${workspace.seat_limit ?? 'unlimited'}`} />
                <Row label="Trial ends" value={day(workspace.trial_ends_at)} />
                <Row label="Paid through" value={day(workspace.current_period_end)} />
                <Row label="Cancels at period end" value={workspace.cancel_at_period_end ? 'Yes' : 'No'} />
              </Section>
              <Section icon={CreditCard} title="Stripe">
                {subscription ? (
                  <>
                    <Row label="Subscription" value={subscription.id} />
                    <Row label="Stripe status" value={subscription.status} />
                    <Row label="Amount" value={money(subscription.amount, subscription.currency, subscription.interval)} />
                    <Row label="Quantity" value={subscription.quantity} />
                    <Row label="Renews" value={day(subscription.current_period_end)} />
                    <Row label="Cancel at period end" value={subscription.cancel_at_period_end ? 'Yes' : 'No'} />
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {workspace.has_billing_account
                      ? 'Billing account linked, but no active subscription could be read.'
                      : 'No paid subscription. This workspace has never checked out.'}
                  </p>
                )}
              </Section>
              <Section icon={CreditCard} title="Owner controls">
                <WorkspaceDetailsForm tenant={workspace} onSaved={handleSaved} />
                <div className="mt-5 border-t border-border pt-5">
                  <WorkspaceModuleAccess tenant={workspace} onSaved={handleSaved} />
                </div>
              </Section>
            </TabsContent>

            <TabsContent value="jobs" className="space-y-3 pt-3">
              <Section icon={Briefcase} title="By status">
                <div className="flex flex-wrap gap-2">
                  {data.jobs.by_status.length === 0 && <p className="text-sm text-muted-foreground">No jobs recorded.</p>}
                  {data.jobs.by_status.map((row) => (
                    <Badge key={row.status} variant="outline" className="capitalize">
                      {row.status.replace(/_/g, ' ')}: {row.count}
                    </Badge>
                  ))}
                </div>
              </Section>
              <Section icon={Briefcase} title="Recent jobs">
                {data.jobs.recent.length === 0 && <p className="text-sm text-muted-foreground">No jobs yet.</p>}
                <div className="divide-y divide-border/60">
                  {data.jobs.recent.map((job) => (
                    <div key={job.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{job.title}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {job.job_number || 'No ref'} · {job.client_name || 'No client'}
                        </p>
                      </div>
                      <Badge variant="outline" className="capitalize shrink-0">{job.status?.replace(/_/g, ' ')}</Badge>
                    </div>
                  ))}
                </div>
              </Section>
              <Section icon={Clock} title="Recent shifts">
                {data.shifts.recent.length === 0 && <p className="text-sm text-muted-foreground">No shifts recorded.</p>}
                <div className="divide-y divide-border/60">
                  {data.shifts.recent.map((shift) => (
                    <div key={shift.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{shift.employee_name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {shift.job_title || 'No job'} · {day(shift.clock_in)}
                        </p>
                      </div>
                      <span className={cn('text-sm shrink-0', shift.clock_out ? 'text-muted-foreground' : 'text-success')}>
                        {shift.clock_out ? `${shift.total_hours ?? 0}h` : 'Open'}
                      </span>
                    </div>
                  ))}
                </div>
              </Section>
            </TabsContent>

            <TabsContent value="people" className="space-y-3 pt-3">
              <Section icon={Users} title={`Members (${data.people.total})`}>
                <div className="divide-y divide-border/60">
                  {data.people.members.map((member) => (
                    <div key={member.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{member.full_name}</p>
                        <p className="text-xs text-muted-foreground truncate">{member.email}</p>
                      </div>
                      <Badge variant="outline" className="capitalize shrink-0">{member.role}</Badge>
                    </div>
                  ))}
                  {data.people.members.length === 0 && (
                    <p className="text-sm text-muted-foreground py-2">No members yet.</p>
                  )}
                </div>
                {data.people.invited > 0 && (
                  <p className="text-xs text-muted-foreground mt-2">
                    {data.people.invited} invited {data.people.invited === 1 ? 'person has' : 'people have'} not signed in yet.
                  </p>
                )}
              </Section>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}