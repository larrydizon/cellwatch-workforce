import React from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import CalendarDayRow from './CalendarDayRow';

// The expanded day: everything scheduled, everything clocked in, the hours
// worked, and the shortcut to put another shift on the roster.
export default function CalendarDayDetail({ day, rows = [], canManage, onAssign, onSelectMember }) {
  const scheduled = rows.filter((row) => row.shift);
  const unscheduled = rows.filter((row) => !row.shift);
  const plannedHours = rows.reduce((sum, row) => sum + row.scheduledHours, 0);
  const workedHours = rows.reduce((sum, row) => sum + row.workedHours, 0);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold">{day.format('dddd, D MMMM YYYY')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {scheduled.length} scheduled · {plannedHours.toFixed(1)}h planned · {workedHours.toFixed(1)}h worked
          </p>
        </div>
        {canManage && (
          <Button size="sm" className="gap-1.5" onClick={onAssign}>
            <Plus className="h-4 w-4" /> Assign schedule
          </Button>
        )}
      </div>

      <div className="space-y-2 p-4">
        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing scheduled or clocked in on this day.</p>
        )}
        {rows.map((row) => (
          <CalendarDayRow key={row.key} row={row} onSelectMember={onSelectMember} />
        ))}
        {unscheduled.length > 0 && (
          <p className="pt-1 text-[11px] text-muted-foreground">
            Clock-ins marked unscheduled were not on the roster. They are saved on this date, so the day still shows where the crew was.
          </p>
        )}
      </div>
    </div>
  );
}