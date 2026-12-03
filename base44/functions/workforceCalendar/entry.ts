import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { MANAGER_ROLES, normalizeEmail, requireMembership } from '../../shared/membership.ts';
import { readAll } from '../../shared/pagination.ts';

const MAX_RANGE_DAYS = 62;

const SHIFT_FIELDS = ['id', 'title', 'job_id', 'job_title', 'assigned_to', 'assigned_name', 'start_time', 'end_time', 'site_address', 'client_name', 'status'];
const ENTRY_FIELDS = ['id', 'employee_email', 'employee_name', 'job_id', 'job_title', 'clock_in', 'clock_out', 'total_hours', 'status', 'clock_in_lat', 'clock_in_lng', 'clock_in_location_source', 'clock_in_location_label'];

function pick(record: any, fields: string[]) {
  const out: any = {};
  for (const field of fields) {
    if (record[field] !== undefined) out[field] = record[field];
  }
  return out;
}

/**
 * Reads the roster and the clock-ins for one date range.
 * Managers see the whole workspace, everyone else only their own work — the
 * shift and time-entry read rules are narrower than the calendar, so the
 * lookup runs server-side with a membership check.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    if (!user?.email || !user?.organization_id) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const start = new Date(String(body.start || ''));
    const end = new Date(String(body.end || ''));
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      return Response.json({ error: 'A valid date range is required' }, { status: 400 });
    }
    if (end.getTime() - start.getTime() > MAX_RANGE_DAYS * 86400000) {
      return Response.json({ error: 'That date range is too wide' }, { status: 400 });
    }

    const svc = base44.asServiceRole;
    await requireMembership(svc, user);

    const isManager = MANAGER_ROLES.has(user.role);
    const requested = String(body.member_email || '').trim();
    const scope = isManager ? requested : String(user.email).trim();
    const orgId = user.organization_id;

    const shiftQuery: any = { organization_id: orgId, start_time: { $gte: start.toISOString(), $lte: end.toISOString() } };
    if (scope) shiftQuery.assigned_to = scope;
    const entryQuery: any = { organization_id: orgId, clock_in: { $gte: start.toISOString(), $lte: end.toISOString() } };
    if (scope) entryQuery.employee_email = scope;
    const openQuery: any = { organization_id: orgId, status: 'active' };
    if (scope) openQuery.employee_email = scope;

    const [shifts, entries, open] = await Promise.all([
      readAll(svc.entities.Shift, shiftQuery, 'start_time'),
      readAll(svc.entities.TimeEntry, entryQuery, 'clock_in'),
      readAll(svc.entities.TimeEntry, openQuery, 'clock_in'),
    ]);

    const byId = new Map<string, any>();
    [...entries, ...open].forEach((entry: any) => byId.set(entry.id, entry));

    return Response.json({
      can_manage: isManager,
      member_email: normalizeEmail(scope) || null,
      shifts: shifts.map((s: any) => pick(s, SHIFT_FIELDS)),
      entries: [...byId.values()].map((e: any) => pick(e, ENTRY_FIELDS)),
    });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Could not load the calendar' }, { status: error?.status || 500 });
  }
}