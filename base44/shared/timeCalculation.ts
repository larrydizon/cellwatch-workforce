export function breakMinutesAt(entry: any, at: Date): number {
 let minutes = Math.max(0, Number(entry.break_minutes) || 0);
 if (entry.break_start && !entry.break_end) {
  const start = new Date(entry.break_start).getTime();
  if (Number.isFinite(start)) minutes += Math.max(0, (at.getTime() - start) / 60000);
 }
 return minutes;
}
export function closeTimeEntry(entry: any, at: Date) {
 const start = new Date(entry.clock_in).getTime();
 if (!Number.isFinite(start)) throw new Error('Invalid clock-in time');
 const elapsed = Math.max(0, (at.getTime() - start) / 60000);
 const breaks = Math.min(elapsed, breakMinutesAt(entry, at));
 const hours = Math.min(24, Math.max(0, (elapsed - breaks) / 60));
 return {clock_out: at.toISOString(), break_minutes: breaks,
 ...(entry.break_start && !entry.break_end ? {break_end: at.toISOString()} : {}),
 status: 'pending_approval', total_hours: Math.round(hours * 100) / 100, is_overtime: hours > 8};
}
