import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { writeAudit } from '../../shared/audit.ts';
import { isWorkspaceReadOnly, seatLimitFor } from '../../shared/access.ts';
import { readApiError } from '../../shared/apiError.ts';

import { MANAGER_ROLES, normalizeEmail, requireMembership, resolveEmployeeAccount, mergeCustomFields, accessError } from '../../shared/membership.ts';
// Consent is personal: an employee records it for themselves, never for someone else.
const CONSENT_FIELDS = [
  'location_consent', 'location_consent_at',
  'presence_consent', 'presence_consent_at',
];
const SELF_FIELDS = new Set([
  'full_name', 'phone', 'address', 'job_title', 'position', 'team', 'skills',
  'emergency_contact_name', 'emergency_contact_phone',
  'emergency_contact_relationship', 'photos', 'custom_fields',
  ...CONSENT_FIELDS,
]);
const MANAGER_FIELDS = new Set([
  ...SELF_FIELDS, 'role', 'user_level', 'employment_type',
  'contract_type', 'ird_number', 'hourly_rate', 'overtime_multiplier',
  'daily_report_required', 'is_active',
  'office_remote', 'presence_camera', 'presence_location', 'presence_device',
]);
const USER_FIELDS = new Set([
  'full_name', 'phone', 'address', 'job_title', 'position', 'team', 'skills',
  'emergency_contact_name', 'emergency_contact_phone',
  'emergency_contact_relationship', 'photos', 'custom_fields', 'role',
  'user_level', 'employment_type', 'contract_type', 'ird_number', 'hourly_rate',
  'overtime_multiplier',
]);

function cleanFields(source: any, allowed: Set<string>) {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source || {})) {
    if (allowed.has(key)) result[key] = value;
  }
  return result;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    if (!user?.email || !user?.organization_id) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body: any = await req.json().catch(() => ({}));
    const isManager = MANAGER_ROLES.has(user.role);
    const requestedEmail = String(body.email || user.email).trim().toLowerCase();
    if (!isManager && requestedEmail !== user.email.toLowerCase()) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const fields = cleanFields(body.fields, isManager ? MANAGER_FIELDS : SELF_FIELDS);
    if (requestedEmail !== user.email.toLowerCase()) {
      for (const key of CONSENT_FIELDS) delete fields[key];
    }

    const svc = base44.asServiceRole;
    const organization = await requireMembership(svc, user);
    const found: any = await svc.entities.Employee.filter({
      organization_id: user.organization_id,
      email: requestedEmail,
    }, { limit: 1 });
    const existing = (Array.isArray(found) ? found : found?.items || [])[0];

    const account = await resolveEmployeeAccount(svc, user.organization_id, requestedEmail, existing);
    if (body.action === 'remove' || fields.is_active === false) {
      if (!isManager) throw accessError('Manager access required');
      if (requestedEmail === normalizeEmail(organization.owner_email) || requestedEmail === normalizeEmail(user.email)) throw accessError('Cannot remove the owner or your own account', 409);
      if (existing) await svc.entities.Employee.update(existing.id, {is_active: false, role: 'user', user_level: ''});
      if (!existing) await svc.entities.Employee.create({organization_id: organization.id, email: requestedEmail, full_name: account?.full_name || requestedEmail, user_id: account?.id || '', is_active: false, role: 'user', user_level: ''});
      if (account) await svc.entities.User.update(account.id, {organization_id: '', role: 'user', user_level: ''});
      await svc.entities.Organization.update(organization.id, {
        member_emails: (organization.member_emails || []).filter((e: any) => normalizeEmail(e) !== requestedEmail),
        pending_invites: (organization.pending_invites || []).filter((i: any) => normalizeEmail(i.email) !== requestedEmail),
      });
      await writeAudit(base44, {organization_id: organization.id, actor_email: user.email, category: 'security', action: 'employee_access_revoked', target: requestedEmail});
      return Response.json({removed: true});
    }
    // Sending the login invitation is decided here, on the server: the invitation
    // is recorded on the organization and handed to the platform's invite service
    // in one step, so the screen gets one definite answer.
    if (body.action === 'invite') {
      const isOwner = normalizeEmail(organization.owner_email) === normalizeEmail(user.email);
      if (!isManager && !isOwner) throw accessError('Manager access required');
      const inviteEmail = normalizeEmail(body.email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail)) return Response.json({ error: 'Enter a valid email address' }, { status: 400 });
      if (isWorkspaceReadOnly(organization)) throw accessError('This workspace is read-only until the subscription is renewed');
      const role = body.role === 'admin' ? 'admin' : 'user';
      if (role === 'admin' && user.role !== 'admin') throw accessError('Only administrators can invite another administrator');

      const limit = seatLimitFor(organization);
      if (limit !== null) {
        const used = await svc.entities.Employee.count({ organization_id: organization.id, is_active: { $ne: false } });
        if ((!existing || existing.is_active === false) && used >= limit) {
          return Response.json(
            { error: `All ${limit} seats on this plan are in use. Upgrade to add more people.` },
            { status: 409 },
          );
        }
      }

      const employeeDetails = {
        organization_id: organization.id, email: inviteEmail, user_id: account?.id || '',
        full_name: String(body.full_name || existing?.full_name || inviteEmail),
        role, user_level: String(body.user_level || ''), is_active: true, invite_status: 'sending', invite_error: '',
        phone: String(body.phone || ''), position: String(body.position || ''), job_title: String(body.job_title || ''),
      };
      let inviteEntry = existing
        ? await svc.entities.Employee.update(existing.id, employeeDetails)
        : await svc.entities.Employee.create(employeeDetails);

      const pending = (organization.pending_invites || []).filter((item: any) => normalizeEmail(item.email) !== inviteEmail);
      await svc.entities.Organization.update(organization.id, {
        member_emails: [...new Set([...(organization.member_emails || []).map(normalizeEmail), inviteEmail])],
        pending_invites: [...pending, {
          email: inviteEmail,
          full_name: String(body.full_name || existing?.full_name || ''),
          role,
          user_level: String(body.user_level || ''),
          phone: String(body.phone || ''),
          position: String(body.position || ''),
          job_title: String(body.job_title || ''),
        }],
      });

      // Use the app-runtime invitation API with the authenticated caller.
      // Service-role clients have no auth/users module; retrying there hid the failure.
      let reason = '';
      try {
        await base44.users.inviteUser(inviteEmail, role);
      } catch (error: any) {
        reason = readApiError(error, 'The invitation service rejected the request.');
      }
      if (reason) console.error('employee invite failed', { email: inviteEmail, reason });
      const sent = !reason;
      const outcome = { invite_status: sent ? 'sent' : 'failed', invite_error: reason,
        ...(sent ? {invite_sent_at: new Date().toISOString()} : {}) };
      let statusWarning = '';
      try {
        inviteEntry = await svc.entities.Employee.update(inviteEntry.id, outcome);
      } catch {
        inviteEntry = {...inviteEntry, ...outcome};
        statusWarning = 'The invitation result could not be saved to the employee record. Refresh to check before resending.';
      }

      await writeAudit(base44, {
        organization_id: organization.id,
        actor_email: user.email,
        actor_name: user.full_name,
        category: 'seats',
        action: sent ? 'employee_invited' : 'employee_invite_failed',
        detail: sent
          ? `${inviteEmail} was invited to the team`
          : `Invitation email to ${inviteEmail} was not sent: ${reason}`,
        target: inviteEmail,
        metadata: { role, user_level: body.user_level || '' },
      }).catch(() => console.error('Could not record invitation audit event'));

      return Response.json({ sent, directory_saved: true, entry: inviteEntry, warning: statusWarning, error: sent ? '' : reason });
    }
    if (existing?.is_active === false && !(isManager && fields.is_active === true)) throw accessError();
    if (fields.role !== undefined && !['user', ...MANAGER_ROLES].includes(String(fields.role))) throw accessError('Invalid role', 400);
    if (fields.custom_fields !== undefined) fields.custom_fields = await mergeCustomFields(svc, organization.id, existing?.custom_fields, fields.custom_fields, isManager);
    // Adding a person is a paid change: the workspace must be writable and have a
    // free seat. The screen blocks this too, but the server is what decides.
    if (!existing || existing.is_active === false) {

      if (isWorkspaceReadOnly(organization)) {
        return Response.json(
          { error: 'This workspace is read-only until the subscription is renewed' },
          { status: 403 },
        );
      }
      const limit = seatLimitFor(organization);
      if (limit !== null) {
        const used = await svc.entities.Employee.count({ organization_id: user.organization_id, is_active: { $ne: false } });
        if (used >= limit) {
          return Response.json(
            { error: `All ${limit} seats on this plan are in use. Upgrade to add more people.` },
            { status: 409 },
          );
        }
      }
    }

    const payload = {
      ...fields,
      user_id: account?.id || '',
      organization_id: user.organization_id,
      email: requestedEmail,
      full_name: String(fields.full_name || existing?.full_name || requestedEmail),
    };
    const entry = existing
      ? await svc.entities.Employee.update(existing.id, payload)
      : await svc.entities.Employee.create(payload);
    if (account) {
      await svc.entities.User.update(account.id, cleanFields(fields, USER_FIELDS));
    }

    // A change of access level is a security event, so it is always recorded.
    if (isManager && existing && (fields.user_level !== undefined || fields.role !== undefined)) {
      const before = `${existing.user_level || ''}|${existing.role || ''}`;
      const level = fields.user_level ?? existing.user_level ?? '';
      const role = fields.role ?? existing.role ?? '';
      if (before !== `${level}|${role}`) {
        await writeAudit(base44, {
          organization_id: user.organization_id,
          actor_email: user.email,
          actor_name: user.full_name,
          category: 'security',
          action: 'access_level_changed',
          detail: `Access level for ${requestedEmail} set to ${level || 'none'} (${role || 'user'})`,
          target: requestedEmail,
          metadata: { from: before, to: `${level}|${role}` },
        });
      }
    }
    return Response.json({ entry });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Request failed' }, { status: error.status || 500 });
  }
}