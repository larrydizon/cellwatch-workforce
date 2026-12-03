import React from 'react';
import { Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { PRESENCE } from '@/lib/workforceCalendar';
import LocationMapLink from '@/components/timeclock/LocationMapLink';
import { cn } from '@/lib/utils';

// One line of the day panel: the roster entry, the clock-in that belongs to
// it, the hours on that job and where the crew member clocked in.
export default function CalendarDayRow({ row, onSelectMember }) {
  const { shift, entry, presence } = row;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border px-3 py-2.5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('h-2.5 w-2.5 rounded-full flex-shrink-0', PRESENCE[presence].dot)} />
          <button
            type="button"
            onClick={() => onSelectMember(row.employeeEmail)}
            className="truncate text-sm font-medium hover:underline"
          >
            {row.employeeName}
          </button>
          {!shift && (
            <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-600">
              Unscheduled
            </Badge>
          )}
          <span className="text-[11px] text-muted-foreground">{PRESENCE[presence].label}</span>
        </div>

        <p className="mt-1 truncate text-xs text-muted-foreground">
          {row.title}{row.siteAddress ? ` · ${row.siteAddress}` : ''}
        </p>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {shift && (
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" /> Planned {row.scheduledLabel}
            </span>
          )}
          {entry && <span>Clocked {row.clockedLabel}</span>}
        </div>

        {entry?.clock_in_lat && entry?.clock_in_lng ? (
          <div className="mt-1.5">
            <LocationMapLink
              lat={entry.clock_in_lat}
              lng={entry.clock_in_lng}
              label={entry.clock_in_location_source === 'manual' ? 'Clock-in location (entered manually)' : 'Clock-in location'}
            />
          </div>
        ) : null}
      </div>

      <div className="flex-shrink-0 text-right">
        <p className="text-sm font-bold">{row.workedHours > 0 ? `${row.workedHours.toFixed(1)}h` : '—'}</p>
        <p className="text-[10px] text-muted-foreground">worked</p>
        {shift && <p className="mt-0.5 text-[10px] text-muted-foreground">{row.scheduledHours.toFixed(1)}h planned</p>}
      </div>
    </div>
  );
}