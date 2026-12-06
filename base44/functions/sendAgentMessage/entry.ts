import { requireMembership } from '../../shared/membership.ts';
import { isPlatformOwner } from '../../shared/platformOwner.ts';
import { normalizeEmail, sendTeamBroadcast } from '../../shared/teamMessaging.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    await requireMembership(base44.asServiceRole, user);
    if (!user) return Response.json({ error: 'Sign in to continue' }, { status: 401 });
    if (String(user.role || '') !== 'admin' && !isPlatformOwner(user)) {
      return Response.json({ error: 'Only company admins can send team messages' }, { status: 403 });
    }

    const body: any = await req.json().catch(() => ({}));
    const approvalId = String(body.approval_id || '');
    if (!approvalId) return Response.json({ error: 'Approval ID is required' }, { status: 400 });

    const svc = base44.asServiceRole;
    const approval: any = await svc.entities.AgentMessageApproval.get(approvalId).catch(() => null);
    const sender = normalizeEmail(user.email);
    if (!approval || approval.organization_id !== user.organization_id || approval.requested_by !== sender) {
      return Response.json({ error: 'Message approval not found' }, { status: 404 });
    }
    if (approval.status !== 'pending') {
      return Response.json({ error: approval.status === 'sent' ? 'This message was already sent' : 'This message is no longer awaiting confirmation' }, { status: 409 });
    }
    if (new Date(approval.expires_at).getTime() <= Date.now()) {
      await svc.entities.AgentMessageApproval.update(approval.id, { status: 'expired' });
      return Response.json({ error: 'This message approval expired. Ask the agent to prepare it again.' }, { status: 409 });
    }

    const organization: any = await svc.entities.Organization.get(user.organization_id).catch(() => null);
    if (!organization) return Response.json({ error: 'Workspace not found' }, { status: 404 });
    await svc.entities.AgentMessageApproval.update(approval.id, {
      status: 'sending',
      confirmed_at: new Date().toISOString(),
    });

    try {
      const result = await sendTeamBroadcast(svc, user, organization, {
        subject: approval.subject,
        message: approval.message,
        channel: approval.channel,
        recipients: 'selected',
        emails: approval.recipient_emails,
      });
      await svc.entities.AgentMessageApproval.update(approval.id, {
        status: 'sent',
        sent_at: new Date().toISOString(),
        result,
      });
      return Response.json({ sent: true, ...result });
    } catch (error: any) {
      await svc.entities.AgentMessageApproval.update(approval.id, {
        status: 'failed',
        error: error?.message || 'Send failed',
      }).catch(() => null);
      throw error;
    }
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Could not send this message' }, { status: error.status || 500 });
  }
}
