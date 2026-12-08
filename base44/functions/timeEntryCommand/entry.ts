import { prestartRequirements, validArrival, workDay } from '../../shared/prestart.ts';
import { requireMembership } from '../../shared/membership.ts';
import { closeTimeEntry } from '../../shared/timeCalculation.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { SHIFT_LIMIT_HOURS } from '../../shared/shiftLimits.ts';
import { writeAudit } from '../../shared/audit.ts';
import { isWorkspaceReadOnly } from '../../shared/access.ts';
import { clockInSiteError } from '../../shared/geofence.ts';
import { isModuleEnabled } from '../../shared/modules.ts';
import { isPlatformOwner } from '../../shared/platformOwner.ts';

const MANAGER_ROLES = new Set(['admin', 'operations_manager', 'supervisor']);
const MAX_SHIFT_HOURS = 24;
const MAX_BREAK_MINUTES = 12 * 60;

function fail(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

function listItems(value: any): any[] {
  return Array.isArray(value) ? value : value?.items || [];
}

function finiteNumber(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function boundedNumber(value: unknown, min: number, max: number, fallback = 0): number {
  return Math.min(max, Math.max(min, finiteNumber(value, fallback)));
}

function coordinates(body: any, prefix: 'clock_in' | 'clock_out') {
  const lat = Number(body?.[`${prefix}_lat`]);
  const lng = Number(body?.[`${prefix}_lng`]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return {};
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return {};
  return { [`${prefix}_lat`]: lat, [`${prefix}_lng`]: lng };
}

function prestartSignature(submission: any): string {
  const answer = (submission?.answers || []).find((item: any) => item.question_id === 'nz_acknowledgement');
  return String(answer?.answer || '').trim().slice(0, 300);
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    if (!user?.email || !user?.organization_id) return fail('Authentication required', 401);

    const body: any = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const isManager = MANAGER_ROLES.has(user.role);
    const svc = base44.asServiceRole;
    await requireMembership(svc, user);

    if (action === 'prestart_status') {
      const org = await svc.entities.Organization.get(user.organization_id);
      const job = body.job_id ? await svc.entities.Job.get(body.job_id) : null;
      if (job && job.organization_id !== org.id) return fail('Job not found', 404);
      return Response.json(await prestartRequirements(svc, org, user.email.toLowerCase(), job));
    }

    const getEntry = async () => {
      if (!body.entry_id) throw new Error('Entry ID is required');
      const entry = await svc.entities.TimeEntry.get(body.entry_id);
      if (!entry || entry.organization_id !== user.organization_id) {
        throw new Error('Time entry not found');
      }
      return entry;
    };

    if (action === 'clock_in' || action === 'admin_clock_in') {
      const actingForAnother = action === 'admin_clock_in';
      if (actingForAnother && !isManager) return fail('Manager access required', 403);

      const employeeEmail = actingForAnother
        ? String(body.employee_email || '').trim().toLowerCase()
        : user.email.toLowerCase();
      const employeeName = actingForAnother
        ? String(body.employee_name || employeeEmail)
        : String(user.full_name || user.email);
      if (!employeeEmail) return fail('Employee is required');

      const existing = listItems(await svc.entities.TimeEntry.filter({
        organization_id: user.organization_id,
        employee_email: employeeEmail,
        status: 'active',
      }, { limit: 1 }));
      if (existing.length) return fail('Employee is already clocked in', 409);

      let job: any = null;
      if (body.job_id) {
        job = await svc.entities.Job.get(body.job_id);
        if (!job || job.organization_id !== user.organization_id) return fail('Job not found', 404);
        // Company employees can choose any company job for clock-in.
        // Assignment is informational; the organization check above still applies.
      }

      // A lapsed workspace cannot start new shifts. Clocking out stays available
      // so nobody is ever trapped in a shift they cannot end.
      const organization: any = await svc.entities.Organization.get(user.organization_id).catch(() => null);
      if (isWorkspaceReadOnly(organization)) {
        return fail('This workspace is read-only until the subscription is renewed', 403);
      }

      const settings = organization?.settings || {};
      // GPS can only be enforced when the workspace is entitled to the module
      // (or the platform owner explicitly enabled it). Free workspaces retain
      // basic timekeeping without being blocked by a location they cannot use.
      const captureGps = isModuleEnabled(organization, 'gps', isPlatformOwner(user))
        && settings.capture_gps !== false;
      // Job selection applies to self-service and manager-assisted clock-in.
      if (!job) {
        return fail('Select the job you are working on before clocking in', 409);
      }

      const clockInPoint: any = coordinates(body, 'clock_in');
      const locationSource = body.clock_in_location_source === 'gps' ? 'gps' : 'manual';

      // GPS enforcement covers every employee. A manager-assisted clock-in would
      // capture the manager's device, not the employee's, so it cannot satisfy
      // the rule. The employee must start the shift from their own device.
      if (captureGps && actingForAnother) {
        return fail('GPS enforcement is on. This employee must clock in from their own device so their location can be verified.', 409);
      }

      if (!actingForAnother && captureGps) {
        // Site enforcement is part of the GPS module and cannot block a Free
        // workspace that only has basic timekeeping.
        const siteError = clockInSiteError(settings, body.clock_in_lat, body.clock_in_lng);
        if (siteError) return fail(siteError, 409);

        const capturedAt = Number(body.location_captured_at);
        const accuracy = Number(body.location_accuracy);
        const freshGps = locationSource === 'gps'
          && clockInPoint.clock_in_lat !== undefined
          && Number.isFinite(capturedAt)
          && Math.abs(Date.now() - capturedAt) <= 2 * 60 * 1000
          && Number.isFinite(accuracy)
          && accuracy >= 0;
        if (!freshGps) {
          return fail('A fresh device GPS location is required to clock in. Turn on precise location access and try again.', 409);
        }
      }
      const requirements = await prestartRequirements(svc, organization, employeeEmail, job);
      // No applicable assignment means there is no pre-start gate. Forms are
      // never guessed from a worker position or an unrelated job.
      const arrival = body.clock_in_source === 'arrival';
      if (arrival && (actingForAnother || !validArrival(job, body, employeeEmail))) return fail('A fresh, accurate location inside the enabled job radius is required for arrival clock-in', 409);
      // Only pre-starts may follow a validated arrival clock-in; other before-shift requirements remain gates.
      const blockers = arrival ? requirements.before.filter((f: any) => f.form_type !== 'prestart') : requirements.before;
      if (blockers.length) return fail(blockers.length + ' required form(s) must be completed before clocking in', 409);

      let signedPrestart: any = null;
      if (!arrival && requirements.prestarts.length) {
        const recent = listItems(await svc.entities.FormSubmission.filter({
          organization_id: organization.id,
          employee_email: employeeEmail,
          job_id: job.id,
          form_template_id: { $in: requirements.prestarts.map((form: any) => form.id) },
          submitted_at: { $gte: new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString() },
        }, { sort: '-submitted_at', limit: 100 }));
        const today = workDay(new Date(), organization.timezone || 'Pacific/Auckland');
        signedPrestart = recent.find((submission: any) =>
          submission.safe_to_start === true &&
          workDay(submission.submitted_at, organization.timezone || 'Pacific/Auckland') === today &&
          prestartSignature(submission));
      }

      const signature = prestartSignature(signedPrestart);
      const entry = await svc.entities.TimeEntry.create({
        organization_id: user.organization_id,
        employee_email: employeeEmail,
        employee_name: employeeName,
        clock_in: new Date().toISOString(),
        status: 'active',
        clock_in_source: arrival ? 'arrival' : 'manual',
        prestart_pending: arrival && requirements.before.some((f: any) => f.form_type === 'prestart'),
        ...(signedPrestart ? {
          prestart_submission_id: signedPrestart.id,
          clock_in_signature: signature,
          clock_in_signed_at: signedPrestart.submitted_at,
        } : {}),
        ...(job ? { job_id: job.id, job_title: job.title } : {}),
        ...(clockInPoint.clock_in_lat === undefined ? {} : {
          ...clockInPoint,
          clock_in_location_source: locationSource,
          ...(locationSource === 'manual' && body.clock_in_location_label
            ? { clock_in_location_label: String(body.clock_in_location_label).slice(0, 300) }
            : {}),
        }),
      });
      return Response.json({ entry });
    }

    const entry: any = await getEntry();
    const ownsEntry = entry.employee_email?.toLowerCase() === user.email.toLowerCase();
    const employeeActions = new Set(['clock_out', 'break_toggle', 'overtime_decision']);
    if (employeeActions.has(action) && !ownsEntry && !isManager) return fail('Forbidden', 403);

    if (action === 'clock_out' || action === 'admin_clock_out') {
      if (action === 'admin_clock_out' && !isManager) return fail('Manager access required', 403);
      if (entry.status !== 'active') return fail('Entry is not active', 409);
      // Forms the admin requires during the shift never hold up clock-out: the
      // time record stays accurate and an unfinished safety form stays due.
      const clockOut = new Date();
      const updated = await svc.entities.TimeEntry.update(entry.id, {
        ...closeTimeEntry(entry, clockOut),
        ...coordinates(body, 'clock_out'),
        ...(action === 'admin_clock_out' ? { notes: `Clocked out by ${user.email}` } : {}),
      });
      return Response.json({ entry: updated });
    }

    if (action === 'break_toggle') {
      if (entry.status !== 'active') return fail('Entry is not active', 409);
      if (entry.break_start && !entry.break_end) {
        const minutes = Math.max(0, Math.round((Date.now() - new Date(entry.break_start).getTime()) / 60000));
        const updated = await svc.entities.TimeEntry.update(entry.id, {
          break_end: new Date().toISOString(),
          break_minutes: Math.min(MAX_BREAK_MINUTES, boundedNumber(entry.break_minutes, 0, MAX_BREAK_MINUTES) + minutes),
        });
        return Response.json({ entry: updated });
      }
      const updated = await svc.entities.TimeEntry.update(entry.id, {
        break_start: new Date().toISOString(),
        break_end: null,
      });
      return Response.json({ entry: updated });
    }

    if (action === 'overtime_decision') {
      if (entry.status !== 'active') return fail('Entry is not active', 409);
      const decision = body.decision === 'accepted' ? 'accepted' : 'declined';
      const overtimeHours = decision === 'accepted' ? boundedNumber(body.overtime_hours, 0.5, 12, 0.5) : 0;
      const updated = await svc.entities.TimeEntry.update(entry.id, {
        overtime_decision: decision,
        overtime_hours: overtimeHours,
      });
      return Response.json({ entry: updated });
    }

    if (!isManager) return fail('Manager access required', 403);

    // Nobody reviews their own timesheet: approving or adjusting it would leave
    // the same person as both the beneficiary and the approver. The workspace
    // owner is the one exception, so a single-owner workspace can still close
    // its own shifts.
    if (entry.employee_email?.toLowerCase() === user.email.toLowerCase()) {
      const organization: any = await svc.entities.Organization.get(user.organization_id).catch(() => null);
      const isOwner = String(organization?.owner_email || '').toLowerCase() === user.email.toLowerCase();
      if (!isOwner) return fail('You cannot approve or adjust your own timesheet', 403);
    }

    if (action === 'approve' || action === 'reject') {
      if (!['pending_approval', 'rejected', 'adjustment_requested'].includes(entry.status)) {
        return fail('Entry is not awaiting review', 409);
      }
      const status = action === 'approve' ? 'approved' : 'rejected';
      const updated = await svc.entities.TimeEntry.update(entry.id, {
        status,
        approved_by: action === 'approve' ? user.email : null,
      });
      await writeAudit(base44, {
        organization_id: user.organization_id,
        actor_email: user.email,
        actor_name: user.full_name,
        category: 'payroll',
        action: `timesheet_${status}`,
        target: entry.employee_email,
        metadata: { entry_id: entry.id },
      });
      return Response.json({ entry: updated });
    }

    if (action === 'adjust') {
      const totalHours = boundedNumber(body.total_hours, 0, MAX_SHIFT_HOURS);
      const breakMinutes = boundedNumber(body.break_minutes, 0, MAX_BREAK_MINUTES);
      const updated = await svc.entities.TimeEntry.update(entry.id, {
        total_hours: totalHours,
        break_minutes: breakMinutes,
        is_overtime: totalHours > SHIFT_LIMIT_HOURS,
      });
      await writeAudit(base44, {
        organization_id: user.organization_id,
        actor_email: user.email,
        actor_name: user.full_name,
        category: 'payroll',
        action: 'timesheet_adjusted',
        target: entry.employee_email,
        metadata: { entry_id: entry.id, total_hours: totalHours, break_minutes: breakMinutes },
      });
      return Response.json({ entry: updated });
    }

    return fail('Unknown action');
  } catch (error: any) {
    const message = error?.message || 'Request failed';
    const status = /not found/i.test(message) ? 404 : /required/i.test(message) ? 400 : 500;
    return fail(message, error.status || status);
  }
}