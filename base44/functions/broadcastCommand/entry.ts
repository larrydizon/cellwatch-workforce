import { requireMembership } from '../../shared/membership.ts';
import { sendTeamBroadcast } from '../../shared/teamMessaging.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';

// Company admin broadcast: recipients are always resolved from the caller's
// organization by the shared messaging service and every send is audited.
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    await requireMembership(base44.asServiceRole, user);
    if (!user) return Response.json({ error: 'Sign in to continue' }, { status: 401 });
    if (String(user.role || '') !== 'admin') {
      return Response.json({ error: 'Only company admins can message the whole team' }, { status: 403 });
    }

    const organizationId = String(user.organization_id || '');
    if (!organizationId) return Response.json({ error: 'No company workspace on this account' }, { status: 400 });

    const svc = base44.asServiceRole;
    const organization: any = await svc.entities.Organization.get(organizationId).catch(() => null);
    if (!organization) return Response.json({ error: 'Workspace not found' }, { status: 404 });

    const body: any = await req.json().catch(() => ({}));
    return Response.json(await sendTeamBroadcast(svc, user, organization, body));
  } catch (error: any) {
    console.error('broadcastCommand failed', error?.message);
    return Response.json({ error: error?.message || 'Could not send this message' }, { status: error.status || 500 });
  }
}
