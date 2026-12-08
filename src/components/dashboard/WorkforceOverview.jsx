import React from 'react';
import { Clock, Briefcase, AlertTriangle, CheckCircle2, FileText, ExternalLink } from 'lucide-react';
import moment from 'moment';
import StatCard from '@/components/dashboard/StatCard';
import ActiveWorkersList from '@/components/dashboard/ActiveWorkersList';
import TodayJobsList from '@/components/dashboard/TodayJobsList';
import WorkforceCalendar from '@/components/calendar/WorkforceCalendar';
import LiveFieldMap from '@/components/dashboard/LiveFieldMap';
import ForceClockOut from '@/components/dashboard/ForceClockOut';
import { uniqueActiveEntries } from '@/lib/activeEntries';
import { widgetIsVisible } from '@/components/dashboard/DashboardWidgetManager';

// The workforce side of the admin home: who is on site, what is scheduled today,
// the live map and the manual clock-out controls.
export default function WorkforceOverview({
  user,
  allTimeEntries = [],
  allJobs = [],
  pendingTimesheets = [],
  calendarMembers = [],
  widgetSettings = {},
}) {
  const dashboardWidgets = /** @type {any} */ (widgetSettings || {});
  const activeWorkers = uniqueActiveEntries(allTimeEntries);
  const todayKey = moment().format('YYYY-MM-DD');
  const todayJobsById = new Map(
    allJobs
      .filter((job) => job.start_date === todayKey)
      .map((job) => [job.id, job])
  );
  activeWorkers.forEach((entry) => {
    const activeJob = allJobs.find((job) => job.id === entry.job_id);
    if (activeJob) todayJobsById.set(activeJob.id, activeJob);
  });
  const todayJobs = [...todayJobsById.values()];
  const unassignedActive = activeWorkers.filter(
    (entry) => !entry.job_id || !todayJobsById.has(entry.job_id)
  );
  const completedToday = allJobs.filter((j) => j.status === 'completed' && j.end_date === moment().format('YYYY-MM-DD'));
  const overtimeEntries = allTimeEntries.filter((t) => t.is_overtime);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard title="Clocked In" value={activeWorkers.length} icon={Clock} color="success" subtitle="Active now" />
        <StatCard title="Today's Jobs" value={todayJobs.length} icon={Briefcase} color="blue" subtitle={unassignedActive.length + ' clock-ins unassigned'} />
        <StatCard title="Completed" value={completedToday.length} icon={CheckCircle2} color="success" subtitle="Today" />
        <StatCard title="Pending Approval" value={pendingTimesheets.length} icon={FileText} color="warning" subtitle="Timesheets" />
        <StatCard title="Overtime" value={overtimeEntries.length} icon={AlertTriangle} color="destructive" subtitle="This period" />
        <StatCard title="Total Jobs" value={allJobs.length} icon={Briefcase} color="purple" subtitle="All time" />
      </div>

      {(dashboardWidgets.custom || []).length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {dashboardWidgets.custom.map((widget) => {
            const safeUrl = /^https?:\/\//i.test(widget.url || '') ? widget.url : '';
            return (
              <div key={widget.id} className="rounded-lg border border-border bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">{widget.title}</h2>
                  {safeUrl && (
                    <a href={safeUrl} target="_blank" rel="noreferrer" className="text-primary" title="Open link">
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{widget.content}</p>
              </div>
            );
          })}
        </div>
      )}

      {(widgetIsVisible(widgetSettings, 'active_workers') || widgetIsVisible(widgetSettings, 'todays_work')) && (
      <div className="grid lg:grid-cols-2 gap-6">
        {widgetIsVisible(widgetSettings, 'active_workers') && <div className="bg-card rounded-lg border border-border">
          <div className="p-5 border-b border-border flex items-center justify-between">
            <h2 className="font-semibold">Active Workers</h2>
            <span className="text-xs bg-success/10 text-success px-2 py-1 rounded-full font-medium">
              {activeWorkers.length} clocked in
            </span>
          </div>
          <div className="p-4">
            <ActiveWorkersList timeEntries={activeWorkers} />
          </div>
        </div>}

        {widgetIsVisible(widgetSettings, 'todays_work') && <div className="bg-card rounded-lg border border-border">
          <div className="p-5 border-b border-border flex items-center justify-between">
            <h2 className="font-semibold">Today's Work</h2>
            <span className="text-xs bg-primary/10 text-primary px-2 py-1 rounded-full font-medium">
              {todayJobs.length} jobs · {unassignedActive.length} unassigned
            </span>
          </div>
          <div className="p-4">
            <TodayJobsList jobs={todayJobs} timeEntries={unassignedActive} />
          </div>
        </div>}
      </div>
      )}

      {widgetIsVisible(widgetSettings, 'live_map') && <div className="bg-card rounded-lg border border-border">
        <div className="p-5 border-b border-border flex items-center justify-between">
          <h2 className="font-semibold">Live Field Map</h2>
          <span className="text-xs bg-success/10 text-success px-2 py-1 rounded-full font-medium flex items-center gap-1">
            <span className="pulse-dot bg-success" />
            {activeWorkers.length} active
          </span>
        </div>
        <div className="p-4">
          <LiveFieldMap timeEntries={activeWorkers} />
        </div>
      </div>}

      {widgetIsVisible(widgetSettings, 'force_clockout') && <div className="bg-card rounded-lg border border-border">
        <div className="p-5 border-b border-border flex items-center justify-between">
          <h2 className="font-semibold">Force Clock-Out</h2>
          <span className="text-xs bg-destructive/10 text-destructive px-2 py-1 rounded-full font-medium">
            Admin only
          </span>
        </div>
        <div className="p-4">
          <ForceClockOut timeEntries={activeWorkers} />
        </div>
      </div>}

      {widgetIsVisible(widgetSettings, 'workforce_calendar') && <div className="rounded-xl border border-border bg-card p-5">
        <WorkforceCalendar
          user={user}
          members={calendarMembers}
          jobs={allJobs}
          title="Company Schedule & Clock-ins"
        />
      </div>}
    </div>
  );
}