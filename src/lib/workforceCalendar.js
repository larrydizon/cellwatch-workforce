import moment from 'moment';

// Presence dot + label shown beside a crew member on a calendar day.
export const PRESENCE = {
  active: { dot: 'bg-success', label: 'Clocked in now' },
  done: { dot: 'bg-success', label: 'Clocked in' },
  missed: { dot: 'bg-destructive', label: 'Not clocked in' },
  upcoming: { dot: 'bg-muted-foreground/40', label: 'Scheduled' },
};

export const emailKey = (value) => String(value || '').trim().toLowerCase();

export function entryHours(entry) {
  if (!entry?.clock_in) return 0;
  if (entry.clock_out) {
    if (typeof entry.total_hours === 'number' && entry.total_hours > 0) return entry.total_hours;
    return Math.max(0, moment(entry.clock_out).diff(moment(entry.clock_in), 'minutes')) / 60;
  }
  // Still on the clock: show the hours worked so far.
  return entry.status === 'active'
    ? Math.max(0, moment().diff(moment(entry.clock_in), 'minutes')) / 60
    : 0;
}

export function shiftHours(shift) {
  if (!shift?.start_time || !shift?.end_time) return 0;
  return Math.max(0, moment(shift.end_time).diff(moment(shift.start_time), 'minutes')) / 60;
}

function presenceFor(day, entry) {
  if (entry?.status === 'active') return 'active';
  if (entry) return 'done';
  return day.isAfter(moment(), 'day') ? 'upcoming' : 'missed';
}

function rowFor(day, shift, entry) {
  const startAt = shift ? moment(shift.start_time) : moment(entry.clock_in);
  const endAt = shift ? moment(shift.end_time) : (entry?.clock_out ? moment(entry.clock_out) : null);
  return {
    key: shift ? `shift-${shift.id}` : `entry-${entry.id}`,
    shift: shift || null,
    entry: entry || null,
    employeeEmail: shift?.assigned_to || entry.employee_email,
    employeeName: shift?.assigned_name || entry.employee_name || entry.employee_email || 'Crew',
    title: shift?.job_title || shift?.title || entry?.job_title || 'Work',
    siteAddress: shift?.site_address || '',
    presence: presenceFor(day, entry),
    startAt: startAt.valueOf(),
    timeLabel: `${startAt.format('h:mma')}${endAt ? `–${endAt.format('h:mma')}` : ' – now'}`,
    scheduledLabel: shift ? `${moment(shift.start_time).format('h:mma')}–${moment(shift.end_time).format('h:mma')}` : '',
    clockedLabel: entry
      ? `${moment(entry.clock_in).format('h:mma')} – ${entry.clock_out ? moment(entry.clock_out).format('h:mma') : 'now'}`
      : '',
    workedHours: entryHours(entry),
    scheduledHours: shiftHours(shift),
  };
}

/**
 * One row per piece of work on a day: a scheduled shift paired with the
 * clock-in that belongs to it, or a clock-in that was never scheduled (it
 * still lands on the day it happened, so the record is always visible).
 */
export function buildDayRows({ day, shifts = [], entries = [], memberEmail = '' }) {
  const member = emailKey(memberEmail);
  const belongs = (email) => !member || emailKey(email) === member;
  const onDay = (value) => !!value && moment(value).isSame(day, 'day');

  const dayShifts = shifts
    .filter((s) => onDay(s.start_time) && belongs(s.assigned_to))
    .sort((a, b) => moment(a.start_time).valueOf() - moment(b.start_time).valueOf());

  // A shift that started yesterday and is still running belongs to today too.
  const stillRunning = (entry) => entry.status === 'active' && day.isSame(moment(), 'day');
  const dayEntries = entries
    .filter((e) => belongs(e.employee_email) && (onDay(e.clock_in) || stillRunning(e)))
    .sort((a, b) => moment(a.clock_in).valueOf() - moment(b.clock_in).valueOf());

  const used = new Set();
  const rows = dayShifts.map((shift) => {
    const match = dayEntries.find((e) => !used.has(e.id)
      && emailKey(e.employee_email) === emailKey(shift.assigned_to)
      && (!shift.job_id || !e.job_id || e.job_id === shift.job_id));
    if (match) used.add(match.id);
    return rowFor(day, shift, match || null);
  });

  dayEntries.forEach((e) => { if (!used.has(e.id)) rows.push(rowFor(day, null, e)); });

  return rows.sort((a, b) => a.startAt - b.startAt);
}