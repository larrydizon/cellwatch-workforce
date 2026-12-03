import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import moment from 'moment';
import { base44 } from '@/api/base44Client';
import { ChevronLeft, ChevronRight, Plus, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import CalendarDayCell from './CalendarDayCell';
import CalendarDayDetail from './CalendarDayDetail';
import AssignShiftModal from './AssignShiftModal';
import { PRESENCE, buildDayRows } from '@/lib/workforceCalendar';
import { cn } from '@/lib/utils';

/**
 * The workforce calendar: one week of scheduled shifts and clock-ins.
 * Managers see the whole crew and can add a shift to any day; everyone else
 * sees their own week (fixedMemberEmail).
 */
export default function WorkforceCalendar({ user, members = [], jobs = [], fixedMemberEmail = '', title = 'Workforce Calendar' }) {
  const [weekStart, setWeekStart] = useState(() => moment().startOf('isoWeek'));
  const [memberEmail, setMemberEmail] = useState('');
  const [selectedDay, setSelectedDay] = useState(() => moment().startOf('day'));
  const [assignOpen, setAssignOpen] = useState(false);

  const scopeEmail = fixedMemberEmail || memberEmail;

  const { data, isLoading, isError } = useQuery({
    queryKey: ['workforce-calendar', user?.organization_id, weekStart.format('YYYY-MM-DD'), scopeEmail],
    queryFn: async () => {
      const response = await base44.functions.invoke('workforceCalendar', {
        start: weekStart.clone().startOf('day').toISOString(),
        end: weekStart.clone().add(7, 'days').startOf('day').toISOString(),
        member_email: scopeEmail || undefined,
      });
      return response.data;
    },
    enabled: !!user?.email,
    refetchInterval: 60000,
  });

  const shifts = data?.shifts || [];
  const entries = data?.entries || [];
  const canManage = !!data?.can_manage && !fixedMemberEmail;

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => weekStart.clone().add(i, 'days')),
    [weekStart]
  );

  const daysWithRows = useMemo(
    () => days.map((day) => ({ day, rows: buildDayRows({ day, shifts, entries, memberEmail: scopeEmail }) })),
    [days, shifts, entries, scopeEmail]
  );

  const weekRows = daysWithRows.flatMap((entry) => entry.rows);
  const weekPlanned = weekRows.reduce((sum, row) => sum + row.scheduledHours, 0);
  const weekWorked = weekRows.reduce((sum, row) => sum + row.workedHours, 0);

  const goWeek = (offset) => {
    const next = weekStart.clone().add(offset, 'week');
    const today = moment().startOf('day');
    const inWeek = today.isSameOrAfter(next, 'day') && today.isBefore(next.clone().add(7, 'days'), 'day');
    setWeekStart(next);
    setSelectedDay(inWeek ? today : next.clone());
  };

  const activeDay = daysWithRows.find((entry) => entry.day.isSame(selectedDay, 'day'));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">
            {weekStart.format('D MMM')} – {weekStart.clone().add(6, 'days').format('D MMM YYYY')}
            {scopeEmail ? ` · ${members.find((m) => m.email === scopeEmail)?.full_name || (fixedMemberEmail ? 'You' : scopeEmail)}` : ' · All crew'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {members.length > 0 && !fixedMemberEmail && (
            <Select value={memberEmail || 'all'} onValueChange={(value) => setMemberEmail(value === 'all' ? '' : value)}>
              <SelectTrigger className="h-9 w-[190px]">
                <SelectValue placeholder="All crew" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All crew</SelectItem>
                {members.map((member) => (
                  <SelectItem key={member.email} value={member.email}>{member.full_name || member.email}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" size="icon" onClick={() => goWeek(-1)} title="Previous week">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => goWeek(0)}>This week</Button>
          <Button variant="outline" size="icon" onClick={() => goWeek(1)} title="Next week">
            <ChevronRight className="h-4 w-4" />
          </Button>
          {canManage && (
            <Button size="sm" className="gap-1.5" onClick={() => setAssignOpen(true)}>
              <Plus className="h-4 w-4" /> Assign
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">
          {weekRows.length} {weekRows.length === 1 ? 'shift' : 'shifts'} · {weekPlanned.toFixed(1)}h planned · {weekWorked.toFixed(1)}h worked
        </span>
        <span className="flex items-center gap-1.5">
          <span className={cn('h-2 w-2 rounded-full', PRESENCE.done.dot)} /> Clocked in
        </span>
        <span className="flex items-center gap-1.5">
          <span className={cn('h-2 w-2 rounded-full', PRESENCE.missed.dot)} /> Not clocked in
        </span>
        <span className="flex items-center gap-1.5">
          <span className={cn('h-2 w-2 rounded-full', PRESENCE.upcoming.dot)} /> Upcoming
        </span>
      </div>

      {isError && <p className="text-sm text-destructive">Could not load the calendar. Try again in a moment.</p>}

      <div className="relative">
        {isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-background/60">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        )}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
          {daysWithRows.map(({ day, rows }) => (
            <CalendarDayCell
              key={day.format('YYYY-MM-DD')}
              day={day}
              rows={rows}
              isToday={day.isSame(moment(), 'day')}
              isSelected={day.isSame(selectedDay, 'day')}
              onSelect={setSelectedDay}
            />
          ))}
        </div>
      </div>

      {activeDay && (
        <CalendarDayDetail
          day={activeDay.day}
          rows={activeDay.rows}
          canManage={canManage}
          onAssign={() => setAssignOpen(true)}
          onSelectMember={(email) => { if (!fixedMemberEmail && email) setMemberEmail(email); }}
        />
      )}

      {canManage && (
        <AssignShiftModal
          open={assignOpen}
          onOpenChange={setAssignOpen}
          date={selectedDay || weekStart}
          members={members}
          jobs={jobs}
          organizationId={user?.organization_id}
        />
      )}
    </div>
  );
}