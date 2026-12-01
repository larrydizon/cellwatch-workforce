import { requireMembership } from '../../shared/membership.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';

// Company admin broadcast: one message to the admin's own team only.
// Recipients are always resolved from the caller's organization, never trusted
// from the request body.

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 200;
const MAX_EMAILS = 50;

function listItems(value: any): any[] {
  return Array.isArray(value) ? value : value?.items || [];
}

function normalizeEmail(value: any): string {
  return String(value || '').trim().toLowerCase();
}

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
    const body: any = await req.json().catch(() => ({}));

    const message = String(body.message || '').trim().slice(0, 4000);
    if (!message) return Response.json({ error: 'Write a message first' }, { status: 400 });

    const subject = String(body.subject || '').trim().slice(0, 160) || 'Message from your admin';
    const channel = ['email', 'chat', 'both'].includes(String(body.channel)) ? String(body.channel) : 'chat';
    const wantsAll = String(body.recipients || 'all') === 'all';
    const selected = Array.isArray(body.emails) ? body.emails.map(normalizeEmail).filter(Boolean) : [];

    const organization: any = await svc.entities.Organization.get(organizationId).catch(() => null);
    if (!organization) return Response.json({ error: 'Workspace not found' }, { status: 404 });

    // Only people who really belong to this company can be addressed.
    const staff = listItems(await svc.entities.Employee.filter({ organization_id: organizationId }, 'full_name', 500));
    const allowed = new Map<string, any>();
    for (const person of staff) {
      const email = normalizeEmail(person.email);
      if (EMAIL_PATTERN.test(email)) allowed.set(email, person);
    }
    for (const email of (organization.member_emails || []).map(normalizeEmail)) {
      if (EMAIL_PATTERN.test(email) && !allowed.has(email)) allowed.set(email, { email });
    }

    const sender = normalizeEmail(user.email);
    const targets = (wantsAll ? [...allowed.keys()] : selected.filter((email: string) => allowed.has(email)))
      .filter((email: string) => email !== sender)
      .slice(0, MAX_RECIPIENTS);

    if (targets.length === 0) {
      return Response.json({ error: 'Choose at least one person in your company' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const result = { recipients: targets.length, notifications: 0, emails_sent: 0, emails_failed: 0, conversation_id: '' };

    // In-app notifications double as the notification history for the send.
    if (channel === 'chat' || channel === 'both') {
      await svc.entities.Notification.bulkCreate(targets.map((email: string) => ({
        organization_id: organizationId,
        recipient_email: email,
        title: subject,
        message,
        type: 'announcement',
        is_read: false,
        link: '/chat',
      }))).then((rows: any) => { result.notifications = listItems(rows).length; }).catch(() => null);

      const conversation = await svc.entities.Conversation.create({
        organization_id: organizationId,
        type: 'announcement',
        title: subject,
        participants: [sender, ...targets],
        last_message: message,
        last_message_at: now,
        last_message_by: sender,
      });
      result.conversation_id = conversation.id;
      await svc.entities.Message.create({
        organization_id: organizationId,
        conversation_id: conversation.id,
        participant_emails: [sender, ...targets],
        sender_email: sender,
        sender_name: user.full_name || sender,
        content: message,
        is_announcement: true,
      });
    }

    if (channel === 'email' || channel === 'both') {
      for (const email of targets.slice(0, MAX_EMAILS)) {
        try {
          await svc.integrations.Core.SendEmail({
            to: email,
            subject,
            body: message,
            from_name: organization.name || 'Your company',
          });
          result.emails_sent += 1;
        } catch {
          result.emails_failed += 1;
        }
      }
    }

    await svc.entities.AuditLog.create({
      organization_id: organizationId,
      actor_email: sender,
      actor_name: user.full_name || sender,
      category: 'general',
      action: 'team_broadcast',
      detail: `${channel === 'email' ? 'Emailed' : channel === 'both' ? 'Emailed and messaged' : 'Messaged'} ${targets.length} team member${targets.length === 1 ? '' : 's'}: ${subject}`,
      target: subject,
      metadata: { channel, recipients: targets.length },
    }).catch(() => null);

    return Response.json(result);
  } catch (error: any) {
    console.error('broadcastCommand failed', error?.message);
    return Response.json({ error: error?.message || 'Could not send this message' }, { status: error.status || 500 });
  }
}