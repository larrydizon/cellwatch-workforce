import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * Self-serve account deletion for workspace members.
 * Workspace owners are refused: they must transfer ownership first so the
 * workspace is never orphaned.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);

    const user = await base44.auth
      .me()
      .catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    if (body?.action !== 'delete') {
      return Response.json({ error: 'Unsupported action' }, { status: 400 });
    }

    const email = (user.email || '').toLowerCase();
    if (!email) return Response.json({ error: 'No email on this account' }, { status: 400 });

    // The platform owner account can never be deleted this way.
    const platformOwners = (secrets.get('PLATFORM_OWNER_EMAILS') || '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    if (platformOwners.includes(email)) {
      return Response.json(
        { error: 'This account manages the platform and cannot be deleted.' },
        { status: 403 }
      );
    }

    const orgId = user.organization_id;
    if (orgId) {
      const org = await base44.asServiceRole.entities.Organization.get(orgId).catch((e) =>
        e.status === 404 ? null : Promise.reject(e)
      );

      if (org && (org.owner_email || '').toLowerCase() === email) {
        return Response.json(
          {
            error:
              'You own this workspace. Transfer ownership to another admin before deleting your account.',
          },
          { status: 403 }
        );
      }

      if (org) {
        const memberEmails = (org.member_emails || []).filter(
          (entry) => String(entry || '').toLowerCase() !== email
        );
        const pendingInvites = (org.pending_invites || []).filter(
          (invite) => String(invite?.email || '').toLowerCase() !== email
        );
        await base44.asServiceRole.entities.Organization.update(org.id, {
          member_emails: memberEmails,
          pending_invites: pendingInvites,
        });
      }
    }

    // Remove the directory record so the seat is freed.
    const employees = await base44.asServiceRole.entities.Employee.filter({ email: user.email });
    for (const employee of employees) {
      await base44.asServiceRole.entities.Employee.delete(employee.id);
    }

    await base44.asServiceRole.entities.User.delete(user.id);

    return Response.json({ success: true });
  } catch (error) {
    console.error('accountCommand failed', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}