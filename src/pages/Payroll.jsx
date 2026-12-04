import { readAll } from '@/lib/readAll';
import PageHeader from '@/components/common/PageHeader';
import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useOutletContext } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DollarSign, Play, ShieldAlert } from 'lucide-react';
import moment from 'moment';
import { toast } from 'sonner';
import {
  computePayrollLines,
  payrollTotals,
  exportPayrollLinesCSV,
  DEFAULT_OT_MULTIPLIER,
} from '@/lib/payroll';
import PayrollPreviewTable from '@/components/payroll/PayrollPreviewTable';
import PayrollRunsList from '@/components/payroll/PayrollRunsList';
import PayrollApprovalQueue from '@/components/payroll/PayrollApprovalQueue';
import AdjustTimeEntryModal from '@/components/timesheets/AdjustTimeEntryModal';
import { runTimeEntryCommand } from '@/lib/timeEntries';

export default function Payroll() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('new');
  const [periodStart, setPeriodStart] = useState(moment().startOf('month').format('YYYY-MM-DD'));
  const [periodEnd, setPeriodEnd] = useState(moment().endOf('month').format('YYYY-MM-DD'));
  const [processing, setProcessing] = useState(false);
  const [busyEntryId, setBusyEntryId] = useState(null);
  const [adjustingEntry, setAdjustingEntry] = useState(null);

  const isAdmin = ['admin', 'operations_manager', 'supervisor'].includes(user?.role);

  const { data: entries = [], isFetching: entriesLoading, isError: entriesError } = useQuery({
    queryKey: ['payroll-entries', user?.organization_id, periodStart, periodEnd],
    queryFn: () => readAll(base44.entities.TimeEntry, { organization_id: user.organization_id, clock_in: { $gte: moment(periodStart).startOf('day').toISOString(), $lt: moment(periodEnd).add(1, 'day').startOf('day').toISOString() } }, '-clock_in'),
    enabled: !!user?.email && isAdmin,
  });

  const { data: rates = [], isFetching: ratesLoading, isError: ratesError } = useQuery({
    queryKey: ['pay-rates', user?.organization_id],
    queryFn: () => readAll(base44.entities.PayRate, { organization_id: user.organization_id }, '-created_date'),
    enabled: !!user?.email && isAdmin,
  });

  const { data: runs = [] } = useQuery({
    queryKey: ['payroll-runs'],
    queryFn: () => base44.entities.PayrollRun.list('-period_end', 50),
    enabled: !!user?.email && isAdmin,
  });

  const lines = useMemo(() => {
    const periodEntries = entries.filter(
      e =>
        e.clock_in &&
        moment(e.clock_in).isSameOrAfter(moment(periodStart), 'day') &&
        moment(e.clock_in).isSameOrBefore(moment(periodEnd), 'day') &&
        e.status === 'approved'
    );
    return computePayrollLines(periodEntries, rates);
  }, [entries, rates, periodStart, periodEnd]);

  const totals = useMemo(() => payrollTotals(lines), [lines]);
  const needsApproval = entries.filter(entry => ['pending_approval', 'rejected', 'adjustment_requested'].includes(entry.status));

  const updateApproval = async (entry, action) => {
    setBusyEntryId(entry.id);
    try {
      await runTimeEntryCommand(action, { entry_id: entry.id });
      await queryClient.invalidateQueries({ queryKey: ['payroll-entries'] });
      await queryClient.invalidateQueries({ queryKey: ['timesheets'] });
      toast.success(action === 'approve' ? 'Time approved' : 'Time denied');
    } catch (error) {
      toast.error(error?.message || 'Could not update time entry');
    } finally {
      setBusyEntryId(null);
    }
  };

  const handleRateChange = async (email, value) => {
    const hourlyRate = value === '' ? 0 : Number(value);
    if (Number.isNaN(hourlyRate)) return;

    const existing = rates.find(r => r.employee_email === email);
    const name = lines.find(l => l.employee_email === email)?.employee_name;

    if (existing) {
      await base44.entities.PayRate.update(existing.id, { hourly_rate: hourlyRate });
    } else {
      await base44.entities.PayRate.create({
        organization_id: user?.organization_id,
        employee_email: email,
        employee_name: name,
        hourly_rate: hourlyRate,
        overtime_multiplier: DEFAULT_OT_MULTIPLIER,
      });
    }
    queryClient.invalidateQueries({ queryKey: ['pay-rates'] });
  };

  const processPayroll = async () => {
    if (entriesLoading || ratesLoading || entriesError || ratesError || periodStart > periodEnd) {
      toast.error('Wait for complete payroll data and check the date range');
      return;
    }
    if (lines.length === 0) {
      toast.error('No approved hours in this period');
      return;
    }
    const missing = lines.filter(l => !l.hourly_rate);
    if (missing.length > 0) {
      toast.error(`Set pay rates for ${missing.length} employee${missing.length === 1 ? '' : 's'} first`);
      return;
    }

    setProcessing(true);
    try {
      await base44.entities.PayrollRun.create({
        organization_id: user?.organization_id,
        period_start: periodStart,
        period_end: periodEnd,
        status: 'processed',
        lines,
        total_hours: totals.hours,
        total_overtime_hours: totals.overtime,
        total_gross: totals.gross,
        employee_count: lines.length,
        processed_by: user?.email,
        processed_at: new Date().toISOString(),
      });
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
      toast.success('Payroll run created');
      setTab('history');
    } finally {
      setProcessing(false);
    }
  };

  const exportRun = (run) => {
    exportPayrollLinesCSV(run.lines || [], `payroll-${run.period_start}-to-${run.period_end}.csv`);
    toast.success('Payroll exported');
  };

  const markPaid = async (run) => {
    await base44.entities.PayrollRun.update(run.id, { status: 'paid' });
    queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
    toast.success('Marked as paid');
  };

  const deleteRun = async (run) => {
    await base44.entities.PayrollRun.delete(run.id);
    queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
    toast.success('Payroll run deleted');
  };

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <ShieldAlert className="mb-3 h-12 w-12 text-muted-foreground opacity-30" />
        <p className="font-medium">Payroll is restricted</p>
        <p className="text-sm text-muted-foreground">Only administrators can access payroll.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <PageHeader
          title="Payroll"
          subtitle="Review employee time, approve exceptions, and generate payroll"
          className="flex-1"
        />
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="new">New Run</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {tab === 'new' ? (
        <>
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Pay Period</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <div className="space-y-2">
                <Label htmlFor="period-start">Start</Label>
                <Input
                  id="period-start"
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="w-full sm:w-44"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="period-end">End</Label>
                <Input
                  id="period-end"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="w-full sm:w-44"
                />
              </div>
              <div className="sm:ml-auto">
                {(entriesError || ratesError) && <p role="alert" className="text-destructive">Payroll data could not be loaded completely. Retry before processing.</p>}
                <Button onClick={processPayroll} disabled={processing || entriesLoading || ratesLoading || entriesError || ratesError || periodStart > periodEnd} className="w-full gap-2 sm:w-auto">
                  <Play className="h-4 w-4" />
                  {processing ? 'Processing…' : 'Process Payroll'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Employees</p>
              <p className="mt-1 text-xl font-bold">{lines.length}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Total Hours</p>
              <p className="mt-1 text-xl font-bold">{totals.hours.toFixed(1)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Overtime Hours</p>
              <p className="mt-1 text-xl font-bold">{totals.overtime.toFixed(1)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Needs Approval</p>
              <p className={`mt-1 text-xl font-bold ${needsApproval.length ? 'text-amber-600 dark:text-amber-400' : ''}`}>{needsApproval.length}</p>
            </div>
          </div>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Time Approval</CardTitle>
              <p className="text-sm text-muted-foreground">Approved time feeds payroll. All other completed entries are marked as needing approval.</p>
            </CardHeader>
            <CardContent>
              <PayrollApprovalQueue
                entries={entries}
                busyId={busyEntryId}
                onApprove={entry => updateApproval(entry, 'approve')}
                onDeny={entry => updateApproval(entry, 'reject')}
                onEdit={setAdjustingEntry}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <DollarSign className="h-4 w-4 text-primary" /> Employees in Period
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PayrollPreviewTable lines={lines} onRateChange={handleRateChange} />
            </CardContent>
          </Card>
        </>
      ) : (
        <PayrollRunsList runs={runs} onExport={exportRun} onMarkPaid={markPaid} onDelete={deleteRun} />
      )}

      <AdjustTimeEntryModal
        entry={adjustingEntry}
        open={!!adjustingEntry}
        onOpenChange={open => { if (!open) setAdjustingEntry(null); }}
      />
    </div>
  );
}