import { requireMembership } from '../../shared/membership.ts';
import { isPlatformOwner } from '../../shared/platformOwner.ts';
import { normalizeEmail, resolveTeamTargets, sanitizeTeamMessage } from '../../shared/teamMessaging.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    await requireMembership(base44.asServiceRole, user);
    if (!user) return Response.json({ error: 'Sign in to continue' }, { status: 401 });
    if (String(user.role || '') !== 'admin' && !isPlatformOwner(user)) {
      return Response.json({ error: 'Only company admins can prepare team messages' }, { status: 403 });
    }

    const organizationId = String(user.organization_id || '');
    const svc = base44.asServiceRole;
    const organization: any = await svc.entities.Organization.get(organizationId).catch(() => null);
    if (!organization) return Response.json({ error: 'Workspace not found' }, { status: 404 });

    const draft = sanitizeTeamMessage(await req.json().catch(() => ({})));
    const sender = normalizeEmail(user.email);
    const targets = await resolveTeamTargets(svc, organization, sender, draft);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const approval = await svc.entities.AgentMessageApproval.create({
      organization_id: organizationId,
      requested_by: sender,
      subject: draft.subject,
      message: draft.message,
      channel: draft.channel,
      recipient_emails: targets,
      recipient_count: targets.length,
      status: 'pending',
      expires_at: expiresAt,
    });

    return Response.json({
      approval_id: approval.id,
      confirmation_required: true,
      subject: draft.subject,
      message: draft.message,
      channel: draft.channel,
      recipient_count: targets.length,
      expires_at: expiresAt,
    });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Could not prepare this message' }, { status: error.status || 500 });
  }
}
