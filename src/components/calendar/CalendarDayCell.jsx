import React from 'react';
import { PRESENCE } from '@/lib/workforceCalendar';
import { cn } from '@/lib/utils';

// One column of the week grid: the crew working that day, each with a
// green (clocked in) or red (not clocked in) dot beside their name.
export default function CalendarDayCell({ day, rows = [], isToday, isSelected, onSelect }) {
  const shown = rows.slice(0, 3);

  return (
    <button
      type="button"
      onClick={() => onSelect(day)}
      className={cn(
        'flex min-h-[150px] flex-col rounded-xl border text-left transition-colors',
        isSelected ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:border-primary/40',
        isToday ? 'bg-primary/5' : 'bg-card'
      )}
    >
      <div className="flex items-center justify-between border-b border-border/70 px-3 py-2">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{day.format('ddd')}</p>
          <p className={cn('text-base font-bold leading-tight', isToday && 'text-primary')}>{day.format('D MMM')}</p>
        </div>
        {rows.length > 0 && (
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
            {rows.length}
          </span>
        )}
      </div>

      <div className="p-2 space-y-1.5 flex-1">
        {shown.map((row) => (
          <div key={row.key} className="rounded-md bg-accent/40 px-2 py-1.5">
            <div className="flex items-center gap-1.5">
              <span className={cn('h-2 w-2 rounded-full flex-shrink-0', PRESENCE[row.presence].dot)} />
              <span className="text-[11px] font-semibold truncate">{row.employeeName}</span>
            </div>
            <p className="text-[10px] text-muted-foreground truncate mt-0.5">{row.title}</p>
            <p className="text-[10px] text-muted-foreground/80 truncate">{row.timeLabel}</p>
          </div>
        ))}
        {rows.length > shown.length && (
          <p className="px-1 text-[10px] text-muted-foreground">+{rows.length - shown.length} more</p>
        )}
        {rows.length === 0 && <p className="text-[10px] text-muted-foreground/50 text-center py-3">No shift</p>}
      </div>
    </button>
  );
}