import { closeTimeEntry } from '../../shared/timeCalculation.ts';
import { maintenanceScope } from '../../shared/maintenance.ts';
import { readAll } from '../../shared/pagination.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { shiftLimitHours, elapsedHours, scheduledClockOut } from '../../shared/shiftLimits.ts';
import { writeAudit } from '../../shared/audit.ts';

// Closes any shift left open past its limit, even when the employee's browser is
// closed. Runs from the scheduled workflow; also safe to trigger by an admin.
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);

    // Fail closed: service-role work must never be reachable anonymously.
    const user: any = await base44.auth.me().catch(() => null);


    const svc = base44.asServiceRole;
    const scope = await maintenanceScope(svc, user);
    const now = new Date();
    const closed: any[] = [];

    const entries = await readAll(svc.entities.TimeEntry, {status: 'active', ...scope});
      for (const entry of entries) {
        if (!entry.clock_in) continue;
        const limit = shiftLimitHours(entry);
        if (elapsedHours(entry, now) < limit) continue;

        const clockOut = scheduledClockOut(entry);
        await svc.entities.TimeEntry.update(entry.id, {
          ...closeTimeEntry(entry, clockOut),
          notes: `Auto clocked out after ${limit} hours`,
        });

        closed.push(entry);

        await writeAudit(base44, {
          organization_id: entry.organization_id,
          category: 'system',
          action: 'shift_auto_closed',
          detail: `Shift auto-closed after ${limit} hours`,
          target: entry.employee_email,
          metadata: { entry_id: entry.id, limit_hours: limit },
        });

        if (entry.employee_email) {
          try {
            await svc.entities.Notification.create({
              organization_id: entry.organization_id,
              recipient_email: entry.employee_email,
              title: 'Shift auto-closed',
              message: `You were automatically clocked out after ${limit} hours. Your timesheet is awaiting approval.`,
              type: 'general',
              link: '/time-clock',
            });
          } catch { /* notification is best-effort */ }
        }
      }


    return Response.json({ closed: closed.length, checked_at: now.toISOString() });
  } catch (error: any) {
    return Response.json({ error: error.message }, { status: error.status || 500 });
  }
}
