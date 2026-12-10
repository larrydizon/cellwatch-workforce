import { requireMembership } from '../../shared/membership.ts';
import { readAll } from '../../shared/pagination.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { normalizePlan, planSeatLimit } from '../../shared/plans.ts';
import { sanitizeModuleSettings } from '../../shared/modules.ts';
import { seedDefaultLevels, promoteWorkspaceAdmin } from '../../shared/workspaceAdmin.ts';
import { seedStarterForms } from '../../shared/starterForms.ts';

const MANAGER_ROLES = new Set(['admin', 'operations_manager', 'supervisor']);
const UPDATE_FIELDS = new Set([
  'name', 'logo', 'description', 'settings', 'member_emails', 'pending_invites',
  'brand_color', 'brand_accent', 'appearance',
  'address', 'phone', 'email', 'website',
  'legal_name', 'business_id', 'industry', 'timezone',
]);
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const PROFILE_TEXT_FIELDS = ['address', 'phone', 'email', 'website', 'legal_name', 'business_id', 'industry', 'timezone'];
const APPEARANCES = new Set(['dark', 'light', 'system']);

function sanitize(value: any, allowed: Set<string>) {
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value || {})) {
    if (allowed.has(key)) output[key] = item;
  }
  return output;
}

function listItems(value: any): any[] {
  return Array.isArray(value) ? value : value?.items || [];
}

const sameEmail = (value: any, email: string) => String(value || '').toLowerCase() === email;

// A person belongs to a company when they were invited to it: an outstanding
// invitation, a recorded membership, or a directory entry an administrator
// added. Newest company first when someone appears more than once.
async function findInvitedOrganization(svc: any, email: string) {
  const archived = await readAll(svc.entities.Employee, {email, is_active: false});
  const blocked = new Set(archived.map((e: any) => e.organization_id));
  const organizations = (await readAll(svc.entities.Organization, {}, '-created_date')).filter((o: any) => !blocked.has(o.id));
  const invited = organizations.find((item: any) =>
    (item.pending_invites || []).some((invite: any) => sameEmail(invite?.email, email))
  );
  if (invited) return invited;
  const member = organizations.find((item: any) =>
    (item.member_emails || []).some((value: any) => sameEmail(value, email))
  );
  if (member) return member;
  const records = listItems(await svc.entities.Employee.filter({ email, is_active: { $ne: false } }, '-created_date', 5));
  const record = records.find((item: any) => item?.organization_id && !blocked.has(item.organization_id));
  if (!record) return null;
  const known = organizations.find((item: any) => item.id === record.organization_id);
  if (known) return known;
  return await svc.entities.Organization.get(record.organization_id).catch(() => null);
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    if (!user?.email) return Response.json({ error: 'Authentication required' }, { status: 401 });
    const body: any = await req.json().catch(() => ({}));
    const svc = base44.asServiceRole;

    if (body.action === 'claim_invite') {
      // Invitation acceptance and the platform login callback can race. If the
      // account is already attached to its verified workspace, claiming again
      // is a successful no-op rather than a 409 shown on first sign-in.
      if (user.organization_id) {
        const existing: any = await requireMembership(svc, user);
        return Response.json({
          organization: { id: existing.id, name: existing.name },
          invite: null,
          already_member: true,
        });
      }
      const email = String(user.email).toLowerCase();
      const organization: any = await findInvitedOrganization(svc, email);
      // No invitation anywhere: this is a genuine new subscriber, and the
      // caller may create a workspace of their own.
      if (!organization) return Response.json({ organization: null });
      const invite = (organization.pending_invites || []).find(
        (item: any) => sameEmail(item?.email, email),
      ) || null;
      // Membership is granted here, by the server, only for an organization the
      // user was actually invited to. The field is locked on the user record, so
      // nobody can point their own account at another workspace.
      await svc.entities.User.update(user.id, {
        organization_id: organization.id,
        role: invite?.role === 'admin' ? 'admin' : 'user',
        ...(invite ? {
          phone: invite.phone || '',
          position: invite.position || '',
          job_title: invite.job_title || '',
          user_level: invite.user_level || '',
        } : {}),
      });
      return Response.json({ organization: { id: organization.id, name: organization.name }, invite });
    }

    // Repair for workspaces created before administrator bootstrap existed: only
    // the workspace's recorded owner is ever promoted, never any other member.
    if (body.action === 'ensure_owner_admin') {
      if (!user.organization_id) return Response.json({ error: 'Organization required' }, { status: 400 });
      const workspace: any = await svc.entities.Organization.get(user.organization_id);
      if (!workspace) return Response.json({ error: 'Organization not found' }, { status: 404 });
      if (String(workspace.owner_email || '').toLowerCase() !== user.email.toLowerCase()) {
        return Response.json({ promoted: false, reason: 'not_owner' });
      }
      await seedDefaultLevels(svc, workspace.id);
      await promoteWorkspaceAdmin(svc, workspace.id, user.email, user.id);
      return Response.json({ promoted: true });
    }

    if (body.action === 'create_workspace') {
      if (user.organization_id) return Response.json({ error: 'User already has a workspace' }, { status: 409 });
      // An invited employee joins the company that invited them. They can never
      // start a second company from the same sign-up.
      const invitedTo: any = await findInvitedOrganization(svc, String(user.email).toLowerCase());
      if (invitedTo) {
        return Response.json({
          error: `You have already been invited to ${invitedTo.name || 'an existing company'}. Sign in again to join it.`,
          organization: { id: invitedTo.id, name: invitedTo.name },
        }, { status: 409 });
      }
      const name = String(body.name || '').trim().slice(0, 120);
      if (!name) return Response.json({ error: 'Organization name is required' }, { status: 400 });
      // The plan chosen on the public pricing page carries through sign-up: the
      // workspace starts on a trial at that plan's seat limit, with no payment taken.
      const plan = normalizePlan(body.plan);
      const organization = await svc.entities.Organization.create({
        name,
        owner_email: user.email,
        member_emails: [user.email],
        pending_invites: [],
        plan,
        plan_status: 'trial',
        seat_limit: planSeatLimit(plan) ?? 5,
        trial_ends_at: new Date(Date.now() + 14 * 86400000).toISOString(),
      });
      // The creator is the workspace's first administrator, with the standard
      // permission levels already seeded so the admin menu works immediately.
      await seedDefaultLevels(svc, organization.id);
      await promoteWorkspaceAdmin(svc, organization.id, user.email, user.id);
      // The curated starter forms give the new workspace a usable Forms tab
      // from day one. Safe to retry — seeding is idempotent.
      await seedStarterForms(svc, organization.id).catch((error: any) => {
        console.error('starter form seeding failed', error?.message);
      });
      // The creator's membership is set here rather than from the browser.
      await svc.entities.User.update(user.id, { organization_id: organization.id });
      return Response.json({ organization });
    }

    if (!user.organization_id) return Response.json({ error: 'Organization required' }, { status: 400 });
    const organization: any = await requireMembership(svc, user);
    const owner = organization?.owner_email?.toLowerCase();
    const email = user.email.toLowerCase();
    const isMember = owner === email || (organization?.member_emails || []).map((item: string) => item.toLowerCase()).includes(email);
    if (!organization || !isMember) return Response.json({ error: 'Organization not found' }, { status: 404 });
    if (owner !== email && !MANAGER_ROLES.has(user.role)) {
      return Response.json({ error: 'Manager access required' }, { status: 403 });
    }

    const changes: any = sanitize(body.changes, UPDATE_FIELDS);
    if (changes.name !== undefined) {
      const name = String(changes.name || '').trim().slice(0, 120);
      if (!name) return Response.json({ error: 'Organization name is required' }, { status: 400 });
      changes.name = name;
    }
    if (changes.logo !== undefined) changes.logo = String(changes.logo || '').trim().slice(0, 500);
    if (changes.description !== undefined) changes.description = String(changes.description || '').trim().slice(0, 500);
    for (const field of PROFILE_TEXT_FIELDS) {
      if (changes[field] !== undefined) changes[field] = String(changes[field] || '').trim().slice(0, 200);
    }
    if (changes.brand_color !== undefined) {
      changes.brand_color = HEX_COLOR.test(String(changes.brand_color || '')) ? changes.brand_color : '';
    }
    if (changes.brand_accent !== undefined) {
      changes.brand_accent = HEX_COLOR.test(String(changes.brand_accent || '')) ? changes.brand_accent : '';
    }
    if (changes.appearance !== undefined) {
      changes.appearance = APPEARANCES.has(changes.appearance) ? changes.appearance : 'dark';
    }
    if (changes.settings !== undefined) {
      const settings = changes.settings && typeof changes.settings === 'object' ? { ...changes.settings } : {};
      if (settings.modules !== undefined) {
        settings.modules = sanitizeModuleSettings(organization.plan || 'free', settings.modules);
      }
      // Platform-console overrides are privileged. Company owners and admins may
      // manage their entitled toggles, but cannot grant themselves paid modules
      // or remove a console-enforced restriction.
      settings.module_overrides = organization.settings?.module_overrides || {};
      changes.settings = settings;
    }
    if (changes.member_emails) {
      changes.member_emails = [...new Set(
        changes.member_emails.map((item: unknown) => String(item).trim().toLowerCase()).filter(Boolean)
      )];
      if (!changes.member_emails.includes(owner)) changes.member_emails.push(owner);
    }
    if (changes.pending_invites) {
      changes.pending_invites = changes.pending_invites.slice(0, 500).map((invite: any) => ({
        email: String(invite.email || '').trim().toLowerCase(),
        full_name: String(invite.full_name || '').slice(0, 120),
        role: invite.role === 'admin' ? 'admin' : 'user',
        user_level: String(invite.user_level || '').slice(0, 80),
        phone: String(invite.phone || '').slice(0, 40),
        position: String(invite.position || '').slice(0, 80),
        job_title: String(invite.job_title || '').slice(0, 120),
      })).filter((invite: any) => invite.email);
    }
    const updated = await svc.entities.Organization.update(organization.id, changes);
    return Response.json({ organization: updated });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Request failed' }, { status: error.status || 500 });
  }
}