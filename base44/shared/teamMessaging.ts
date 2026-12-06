const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 200;
const MAX_EMAILS = 50;

export class TeamMessagingError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function listItems(value: any): any[] {
  return Array.isArray(value) ? value : value?.items || [];
}

export function normalizeEmail(value: any): string {
  return String(value || '').trim().toLowerCase();
}

export function sanitizeTeamMessage(body: any) {
  const message = String(body?.message || '').trim().slice(0, 4000);
  if (!message) throw new TeamMessagingError('Write a message first');
  const subject = String(body?.subject || '').trim().slice(0, 160) || 'Message from your admin';
  const channel = ['email', 'chat', 'both'].includes(String(body?.channel)) ? String(body.channel) : 'chat';
  const recipients = String(body?.recipients || 'all') === 'all' ? 'all' : 'selected';
  const emails = Array.isArray(body?.emails) ? body.emails.map(normalizeEmail).filter(Boolean) : [];
  return { message, subject, channel, recipients, emails };
}

export async function resolveTeamTargets(svc: any, organization: any, sender: string, draft: any): Promise<string[]> {
  const staff = listItems(await svc.entities.Employee.filter({ organization_id: organization.id }, 'full_name', 500));
  const allowed = new Map<string, any>();
  for (const person of staff) {
    const email = normalizeEmail(person.email);
    if (EMAIL_PATTERN.test(email)) allowed.set(email, person);
  }
  for (const email of (organization.member_emails || []).map(normalizeEmail)) {
    if (EMAIL_PATTERN.test(email) && !allowed.has(email)) allowed.set(email, { email });
  }
  const targets = (draft.recipients === 'all'
    ? [...allowed.keys()]
    : draft.emails.filter((email: string) => allowed.has(email)))
    .filter((email: string) => email !== sender)
    .slice(0, MAX_RECIPIENTS);
  if (!targets.length) throw new TeamMessagingError('Choose at least one person in your company');
  return targets;
}

export async function sendTeamBroadcast(svc: any, user: any, organization: any, body: any) {
  const draft = sanitizeTeamMessage(body);
  const sender = normalizeEmail(user.email);
  const targets = await resolveTeamTargets(svc, organization, sender, draft);
  const now = new Date().toISOString();
  const result = { recipients: targets.length, notifications: 0, emails_sent: 0, emails_failed: 0, conversation_id: '' };

  if (draft.channel === 'chat' || draft.channel === 'both') {
    await svc.entities.Notification.bulkCreate(targets.map((email: string) => ({
      organization_id: organization.id,
      recipient_email: email,
      title: draft.subject,
      message: draft.message,
      type: 'announcement',
      is_read: false,
      link: '/chat',
    }))).then((rows: any) => { result.notifications = listItems(rows).length; }).catch(() => null);

    const conversation = await svc.entities.Conversation.create({
      organization_id: organization.id,
      type: 'announcement',
      title: draft.subject,
      participants: [sender, ...targets],
      last_message: draft.message,
      last_message_at: now,
      last_message_by: sender,
    });
    result.conversation_id = conversation.id;
    await svc.entities.Message.create({
      organization_id: organization.id,
      conversation_id: conversation.id,
      participant_emails: [sender, ...targets],
      sender_email: sender,
      sender_name: user.full_name || sender,
      content: draft.message,
      is_announcement: true,
    });
  }

  if (draft.channel === 'email' || draft.channel === 'both') {
    const emailTargets = targets.slice(0, MAX_EMAILS);
    for (let index = 0; index < emailTargets.length; index += 6) {
      const batch = emailTargets.slice(index, index + 6);
      const settled = await Promise.allSettled(batch.map((email: string) => svc.integrations.Core.SendEmail({
        to: email,
        subject: draft.subject,
        body: draft.message,
        from_name: organization.name || 'Your company',
      })));
      result.emails_sent += settled.filter((item) => item.status === 'fulfilled').length;
      result.emails_failed += settled.filter((item) => item.status === 'rejected').length;
    }
  }

  await svc.entities.AuditLog.create({
    organization_id: organization.id,
    actor_email: sender,
    actor_name: user.full_name || sender,
    category: 'general',
    action: 'team_broadcast',
    detail: `${draft.channel === 'email' ? 'Emailed' : draft.channel === 'both' ? 'Emailed and messaged' : 'Messaged'} ${targets.length} team member${targets.length === 1 ? '' : 's'}: ${draft.subject}`,
    target: draft.subject,
    metadata: { channel: draft.channel, recipients: targets.length },
  }).catch(() => null);

  return result;
}
