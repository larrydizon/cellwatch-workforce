import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { requirePlatformOwner } from '../../shared/platformOwner.ts';
import { PLAN_SEATS } from '../../shared/plans.ts';
import { MODULE_KEYS, isModuleEnabled } from '../../shared/modules.ts';
import { seedStarterForms } from '../../shared/starterForms.ts';

// Owner-only console data. Every request is gated by requirePlatformOwner, so an
// organization admin calling this endpoint directly gets a 403 regardless of UI.

const STATUSES = new Set(['trial', 'active', 'past_due', 'canceled']);
const PLANS = new Set(['free', 'starter', 'pro', 'enterprise']);
const APP_ROLES = new Set(['admin', 'user']);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TRIAL_SOON_DAYS = 7;
const TRIAL_RESET_DAYS = 14;
const DAY_MS = 86400000;

// The workspace details an owner may change from the console.
const WORKSPACE_TEXT_FIELDS = [
  'name', 'owner_email', 'phone', 'email', 'website', 'address', 'timezone',
  'description', 'industry', 'legal_name',
];
// The user details an owner may change from the console.
const USER_TEXT_FIELDS = ['full_name', 'job_title', 'phone', 'position', 'team', 'user_level'];

function normalizeEmail(value: any): string {
  return String(value || '').trim().toLowerCase();
}

// Rejects bad values before anything is written.
function validateWorkspaceChanges(source: any): string | null {
  if (source?.plan !== undefined && !PLANS.has(String(source.plan))) return 'Unknown plan';
  if (source?.seat_limit !== undefined && source?.seat_limit !== null && source?.seat_limit !== '') {
    const limit = Math.round(Number(source.seat_limit));
    if (!Number.isFinite(limit) || limit < 1 || limit > 10000) return 'Seat limit must be between 1 and 10000';
  }
  if (source?.owner_email !== undefined && String(source.owner_email).trim() && !EMAIL_PATTERN.test(normalizeEmail(source.owner_email))) {
    return 'Enter a valid owner email address';
  }
  return null;
}

function workspaceChanges(source: any) {
  const changes: Record<string, any> = {};
  for (const key of WORKSPACE_TEXT_FIELDS) {
    if (source?.[key] !== undefined) changes[key] = String(source[key] ?? '').trim();
  }
  if (changes.owner_email !== undefined) changes.owner_email = normalizeEmail(changes.owner_email);
  if (source?.plan !== undefined) changes.plan = String(source.plan);
  if (source?.seat_limit !== undefined && source.seat_limit !== null && source.seat_limit !== '') {
    changes.seat_limit = Math.round(Number(source.seat_limit));
  }
  return changes;
}

// The workspace keeps the invitation, so the invited person is linked to this
// company when they sign in rather than being offered a workspace of their own.
async function recordMembership(svc: any, organization: any, invite: any) {
  const email = normalizeEmail(invite.email);
  const members = Array.from(new Set([
    ...(organization.member_emails || []).map(normalizeEmail).filter(Boolean),
    email,
  ]));
  const pending = (organization.pending_invites || [])
    .filter((item: any) => normalizeEmail(item?.email) !== email);
  pending.push({ ...invite, email });
  await svc.entities.Organization.update(organization.id, { member_emails: members, pending_invites: pending });
}

function userView(user: any, organizations: Map<string, any>) {
  const organization = organizations.get(String(user?.organization_id || ''));
  return {
    id: user?.id || '',
    email: user?.email || '',
    full_name: user?.full_name || user?.email || '',
    role: user?.role || 'user',
    user_level: user?.user_level || '',
    job_title: user?.job_title || '',
    organization_id: user?.organization_id || '',
    organization_name: organization?.name || '',
    created_date: user?.created_date || null,
  };
}

function listItems(value: any): any[] {
  return Array.isArray(value) ? value : value?.items || [];
}

function toTime(value: any): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Filtering happens in the database, not over the loaded page.
function buildQuery(filter: string, search: string) {
  const query: any = {};
  // Archived workspaces are retained but hidden from every normal view.
  query.is_archived = filter === 'archived' ? true : { $ne: true };
  if (filter === 'ending_soon') {
    query.plan_status = 'trial';
    query.trial_ends_at = { $lte: new Date(Date.now() + TRIAL_SOON_DAYS * DAY_MS).toISOString() };
  } else if (STATUSES.has(filter)) {
    query.plan_status = filter;
  }
  const term = search.trim();
  if (term) {
    const pattern = escapeRegex(term);
    query.$or = [
      { name: { $regex: pattern, $options: 'i' } },
      { owner_email: { $regex: pattern, $options: 'i' } },
    ];
  }
  return query;
}

function moduleAccessView(organization: any) {
  return Object.fromEntries(MODULE_KEYS.map((key) => {
    if (key === 'timekeeping') return [key, { mode: 'enabled', effective: true }];
    const value = organization?.settings?.module_overrides?.[key];
    const mode = value === true ? 'enabled' : value === false ? 'disabled' : 'default';
    return [key, { mode, effective: isModuleEnabled(organization, key) }];
  }));
}

function tenantView(organization: any, seatsUsed: number) {
  const trialEnds = toTime(organization.trial_ends_at);
  const seatLimit = organization.seat_limit ?? null;
  return {
    id: organization.id,
    name: organization.name || 'Untitled workspace',
    owner_email: organization.owner_email || '',
    plan: organization.plan || 'free',
    plan_status: organization.plan_status || 'trial',
    trial_ends_at: organization.trial_ends_at || null,
    trial_days_left: trialEnds === null ? null : Math.ceil((trialEnds - Date.now()) / DAY_MS),
    current_period_end: organization.current_period_end || null,
    cancel_at_period_end: !!organization.cancel_at_period_end,
    seat_limit: seatLimit,
    seats_used: seatsUsed,
    seats_over: seatLimit !== null && seatsUsed > seatLimit,
    member_count: (organization.member_emails || []).length,
    created_date: organization.created_date || null,
    is_archived: !!organization.is_archived,
    archived_at: organization.archived_at || null,
    archived_by: organization.archived_by || '',
    module_access: moduleAccessView(organization),
  };
}

function sumField(rows: any[], key: string): number {
  return (rows || []).reduce((total, row) => total + (Number(row?.[key]) || 0), 0);
}

// Live subscription state straight from Stripe, so the console shows the truth
// even when a webhook has not landed yet.
async function stripeSubscription(subscriptionId: string) {
  if (!subscriptionId) return null;
  const key = Deno.env.get('STRIPE_SECRET_KEY');
  if (!key) return null;
  try {
    const response = await fetch(`https://api.stripe.com/v1/subscriptions/${subscriptionId}`, {
      headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': '2025-10-29.clover' },
    });
    if (!response.ok) return null;
    const data: any = await response.json();
    const item = data?.items?.data?.[0];
    return {
      id: data.id,
      status: data.status,
      amount: item?.price?.unit_amount ?? null,
      currency: item?.price?.currency || null,
      interval: item?.price?.recurring?.interval || null,
      quantity: item?.quantity ?? null,
      current_period_end: data.current_period_end ? new Date(data.current_period_end * 1000).toISOString() : null,
      cancel_at_period_end: !!data.cancel_at_period_end,
      canceled_at: data.canceled_at ? new Date(data.canceled_at * 1000).toISOString() : null,
    };
  } catch {
    return null;
  }
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    const denied = requirePlatformOwner(user);
    if (denied) return denied;

    const svc = base44.asServiceRole;
    const body: any = await req.json().catch(() => ({}));
    const action = String(body.action || 'list');

    if (action === 'extend_trial') {
      const organizationId = String(body.organization_id || '');
      if (!organizationId) return Response.json({ error: 'organization_id is required' }, { status: 400 });
      const days = Math.min(Math.max(Math.round(Number(body.days) || 0), 1), 365);
      const organization: any = await svc.entities.Organization.get(organizationId);
      if (!organization) return Response.json({ error: 'Workspace not found' }, { status: 404 });
      // Extending adds to the remaining time rather than replacing it.
      const current = toTime(organization.trial_ends_at);
      const from = current !== null && current > Date.now() ? current : Date.now();
      const updated = await svc.entities.Organization.update(organizationId, {
        plan_status: 'trial',
        trial_ends_at: new Date(from + days * DAY_MS).toISOString(),
      });
      return Response.json({ organization: updated });
    }

    if (action === 'set_status') {
      const organizationId = String(body.organization_id || '');
      if (!organizationId) return Response.json({ error: 'organization_id is required' }, { status: 400 });
      const status = String(body.status || '');
      if (!STATUSES.has(status)) return Response.json({ error: 'Unknown status' }, { status: 400 });
      const changes: any = { plan_status: status };
      if (status === 'trial') changes.trial_ends_at = new Date(Date.now() + TRIAL_RESET_DAYS * DAY_MS).toISOString();
      const updated = await svc.entities.Organization.update(organizationId, changes);
      return Response.json({ organization: updated });
    }

    if (action === 'set_module_access') {
      const organizationId = String(body.organization_id || '');
      const key = String(body.module_key || '');
      const mode = String(body.mode || 'default');
      if (!organizationId) return Response.json({ error: 'organization_id is required' }, { status: 400 });
      if (!MODULE_KEYS.includes(key) || key === 'timekeeping') {
        return Response.json({ error: 'Unknown or protected module' }, { status: 400 });
      }
      if (!['default', 'enabled', 'disabled'].includes(mode)) {
        return Response.json({ error: 'Unknown module access mode' }, { status: 400 });
      }
      const organization: any = await svc.entities.Organization.get(organizationId).catch(() => null);
      if (!organization) return Response.json({ error: 'Workspace not found' }, { status: 404 });
      const settings = { ...(organization.settings || {}) };
      const overrides = { ...(settings.module_overrides || {}) };
      if (mode === 'default') delete overrides[key];
      else overrides[key] = mode === 'enabled';
      settings.module_overrides = overrides;
      const updated = await svc.entities.Organization.update(organizationId, { settings });
      return Response.json({ organization: updated, module_access: moduleAccessView(updated) });
    }

    if (action === 'create_workspace') {
      const name = String(body.name || '').trim().slice(0, 120);
      if (!name) return Response.json({ error: 'Workspace name is required' }, { status: 400 });
      const ownerEmail = normalizeEmail(body.owner_email);
      if (ownerEmail && !EMAIL_PATTERN.test(ownerEmail)) {
        return Response.json({ error: 'Enter a valid owner email address' }, { status: 400 });
      }
      const plan = PLANS.has(String(body.plan)) ? String(body.plan) : 'free';
      const requestedSeats = Number(body.seat_limit);
      const planSeats = PLAN_SEATS[plan];
      const seatLimit = Number.isFinite(requestedSeats) && requestedSeats > 0
        ? Math.round(requestedSeats)
        : (planSeats === null ? 1000 : planSeats ?? 5);

      const organization: any = await svc.entities.Organization.create({
        name,
        owner_email: ownerEmail,
        plan,
        plan_status: 'trial',
        trial_ends_at: new Date(Date.now() + TRIAL_RESET_DAYS * DAY_MS).toISOString(),
        seat_limit: seatLimit,
        member_emails: ownerEmail ? [ownerEmail] : [],
        pending_invites: ownerEmail ? [{ email: ownerEmail, role: 'admin', full_name: name }] : [],
        settings: {},
      });

      // Every new workspace opens with the same starter library of forms.
      await seedStarterForms(svc, organization.id).catch(() => null);

      let seatsUsed = 0;
      if (ownerEmail) {
        const owner = (await svc.entities.User.filter({ email: ownerEmail }, '-created_date', 1))[0];
        // An existing account with no workspace joins this one straight away.
        if (owner && !owner.organization_id) {
          await svc.entities.User.update(owner.id, { organization_id: organization.id, role: 'admin' }).catch(() => null);
        }
        if (owner) {
          await svc.entities.Employee.create({
            organization_id: organization.id,
            user_id: owner.id,
            email: ownerEmail,
            full_name: owner.full_name || ownerEmail,
            role: 'admin',
          }).catch(() => null);
          seatsUsed = 1;
        }
      }

      return Response.json({ organization: tenantView(organization, seatsUsed) });
    }

    if (action === 'update_workspace') {
      const organizationId = String(body.organization_id || '');
      if (!organizationId) return Response.json({ error: 'organization_id is required' }, { status: 400 });
      const source = body.changes || {};
      const invalid = validateWorkspaceChanges(source);
      if (invalid) return Response.json({ error: invalid }, { status: 400 });

      const changes = workspaceChanges(source);
      // A new owner email is also made a member, so they are linked on sign-in.
      if (changes.owner_email) {
        const current: any = await svc.entities.Organization.get(organizationId).catch(() => null);
        const members = Array.from(new Set([
          ...(current?.member_emails || []).map(normalizeEmail).filter(Boolean),
          changes.owner_email,
        ]));
        changes.member_emails = members;
      }

      const updated = await svc.entities.Organization.update(organizationId, changes);
      return Response.json({ organization: updated });
    }

    if (action === 'list_users') {
      const organizationId = String(body.organization_id || '');
      const term = String(body.search || '').trim().toLowerCase().slice(0, 120);
      const query: any = organizationId ? { organization_id: organizationId } : {};

      const [users, organizations] = await Promise.all([
        svc.entities.User.filter(query, '-created_date', 500),
        svc.entities.Organization.list('-created_date', 500),
      ]);

      const orgs = listItems(organizations);
      const orgMap = new Map(orgs.map((item: any) => [item.id, item]));
      const rows: any[] = listItems(users).map((item: any) => userView(item, orgMap));

      // People who were invited but have not signed in yet still belong here, so
      // an owner can see the whole picture and not just accepted accounts.
      const known = new Set(rows.map((row: any) => row.email.toLowerCase()));
      for (const organization of orgs) {
        if (organizationId && organization.id !== organizationId) continue;
        for (const invite of organization.pending_invites || []) {
          const email = normalizeEmail(invite?.email);
          if (!email || known.has(email)) continue;
          known.add(email);
          rows.push({
            id: `invite:${organization.id}:${email}`,
            email,
            full_name: invite.full_name || email,
            role: invite.role || 'user',
            user_level: invite.user_level || '',
            job_title: invite.job_title || '',
            organization_id: organization.id,
            organization_name: organization.name || '',
            created_date: null,
            pending: true,
          });
        }
      }

      const visible = term
        ? rows.filter((row: any) =>
          row.email.toLowerCase().includes(term)
          || row.full_name.toLowerCase().includes(term)
          || row.organization_name.toLowerCase().includes(term))
        : rows;

      return Response.json({
        users: visible,
        workspaces: orgs.map((item: any) => ({ id: item.id, name: item.name || 'Untitled workspace' })),
        metrics: {
          total: visible.length,
          admins: visible.filter((row: any) => row.role === 'admin').length,
          unassigned: visible.filter((row: any) => !row.organization_id).length,
        },
      });
    }

    if (action === 'create_user') {
      const email = normalizeEmail(body.email);
      if (!EMAIL_PATTERN.test(email)) return Response.json({ error: 'Enter a valid email address' }, { status: 400 });
      const organizationId = String(body.organization_id || '');
      if (!organizationId) return Response.json({ error: 'Choose a workspace for this user' }, { status: 400 });
      const organization: any = await svc.entities.Organization.get(organizationId).catch(() => null);
      if (!organization) return Response.json({ error: 'Workspace not found' }, { status: 404 });

      const role = APP_ROLES.has(String(body.role)) ? String(body.role) : 'user';
      const fullName = String(body.full_name || '').trim().slice(0, 120) || email;
      const existing = (await svc.entities.User.filter({ email }, '-created_date', 1))[0];

      if (existing?.organization_id && existing.organization_id !== organizationId) {
        const current: any = await svc.entities.Organization.get(existing.organization_id).catch(() => null);
        return Response.json({
          error: `${email} already belongs to ${current?.name || 'another workspace'}. Move them from the users list instead.`,
        }, { status: 409 });
      }

      // The login invite itself is sent from the console screen; here the account
      // is linked to the workspace and the invitation recorded, so they land in
      // this company when they accept.
      if (existing) {
        await svc.entities.User.update(existing.id, {
          organization_id: organizationId,
          role,
          ...(body.full_name ? { full_name: fullName } : {}),
        });
      }

      await recordMembership(svc, organization, {
        email,
        full_name: fullName,
        role,
        user_level: String(body.user_level || ''),
      });

      const record = {
        organization_id: organizationId,
        email,
        full_name: fullName,
        role,
        user_level: String(body.user_level || ''),
        job_title: String(body.job_title || ''),
        user_id: existing?.id,
      };
      const listed = listItems(await svc.entities.Employee.filter({ organization_id: organizationId, email }, { limit: 1 }))[0];
      const entry = listed
        ? await svc.entities.Employee.update(listed.id, record)
        : await svc.entities.Employee.create(record);

      return Response.json({
        user: userView(existing || { email, full_name: fullName, role, organization_id: organizationId }, new Map([[organizationId, organization]])),
        entry,
      });
    }

    if (action === 'update_user') {
      const userId = String(body.user_id || '');
      if (!userId) return Response.json({ error: 'user_id is required' }, { status: 400 });
      // A malformed id is simply "not found", not a server error.
      const target: any = await svc.entities.User.filter({ id: userId }, '-created_date', 1)
        .then((rows: any) => (Array.isArray(rows) ? rows[0] : null))
        .catch(() => null);
      if (!target) return Response.json({ error: 'User not found' }, { status: 404 });

      const source = body.changes || {};
      const changes: any = {};
      for (const key of USER_TEXT_FIELDS) {
        if (source[key] !== undefined) changes[key] = String(source[key] ?? '').trim();
      }
      if (source.role !== undefined) {
        if (!APP_ROLES.has(String(source.role))) return Response.json({ error: 'Unknown role' }, { status: 400 });
        changes.role = String(source.role);
      }

      const email = normalizeEmail(target.email);
      const nextOrgId = source.organization_id !== undefined
        ? String(source.organization_id || '')
        : String(target.organization_id || '');

      if (nextOrgId && nextOrgId !== target.organization_id) {
        const next: any = await svc.entities.Organization.get(nextOrgId).catch(() => null);
        if (!next) return Response.json({ error: 'Workspace not found' }, { status: 404 });
        changes.organization_id = nextOrgId;

        // The directory record follows the person into their new workspace.
        const records = listItems(await svc.entities.Employee.filter({ email }, '-created_date', 10));
        const here = records.find((item: any) => item.organization_id === target.organization_id);
        const there = records.find((item: any) => item.organization_id === nextOrgId);
        if (here && !there) {
          await svc.entities.Employee.update(here.id, { organization_id: nextOrgId });
        } else if (!there) {
          await svc.entities.Employee.create({
            organization_id: nextOrgId,
            user_id: target.id,
            email,
            full_name: target.full_name || email,
            role: changes.role || target.role || 'user',
          });
        }

        if (target.organization_id) {
          const previous: any = await svc.entities.Organization.get(target.organization_id).catch(() => null);
          if (previous) {
            await svc.entities.Organization.update(previous.id, {
              member_emails: (previous.member_emails || []).filter((value: string) => normalizeEmail(value) !== email),
              pending_invites: (previous.pending_invites || []).filter((item: any) => normalizeEmail(item?.email) !== email),
            });
          }
        }

        await recordMembership(svc, next, {
          email,
          full_name: changes.full_name || target.full_name || email,
          role: changes.role || target.role || 'user',
          user_level: changes.user_level ?? target.user_level ?? '',
        });
      } else if (changes.role !== undefined || changes.full_name !== undefined || changes.user_level !== undefined) {
        // Keep the workspace directory in step with the account.
        const listed = listItems(await svc.entities.Employee.filter({
          organization_id: target.organization_id || '',
          email,
        }, { limit: 1 }))[0];
        if (listed) {
          const sync: any = {};
          if (changes.role !== undefined) sync.role = changes.role;
          if (changes.full_name !== undefined) sync.full_name = changes.full_name;
          if (changes.user_level !== undefined) sync.user_level = changes.user_level;
          await svc.entities.Employee.update(listed.id, sync);
        }
      }

      const updated = await svc.entities.User.update(userId, changes);
      const organization: any = changes.organization_id
        ? await svc.entities.Organization.get(changes.organization_id).catch(() => null)
        : null;
      const orgMap = new Map(organization ? [[organization.id, organization]] : []);
      if (target.organization_id && !organization) {
        const current: any = await svc.entities.Organization.get(target.organization_id).catch(() => null);
        if (current) orgMap.set(current.id, current);
      }

      return Response.json({ user: userView(updated, orgMap) });
    }

    if (action === 'archive_workspace' || action === 'restore_workspace') {
      const organizationId = String(body.organization_id || '');
      if (!organizationId) return Response.json({ error: 'organization_id is required' }, { status: 400 });
      const existing: any = await svc.entities.Organization.get(organizationId).catch(() => null);
      if (!existing) return Response.json({ error: 'Workspace not found' }, { status: 404 });
      const archiving = action === 'archive_workspace';
      const updated = await svc.entities.Organization.update(organizationId, {
        is_archived: archiving,
        archived_at: archiving ? new Date().toISOString() : '',
        archived_by: archiving ? (user.email || '') : '',
      });
      return Response.json({ organization: updated, archived: archiving });
    }

    if (action === 'workspace_detail') {
      const organizationId = String(body.organization_id || '');
      if (!organizationId) return Response.json({ error: 'organization_id is required' }, { status: 400 });
      const organization: any = await svc.entities.Organization.get(organizationId).catch(() => null);
      if (!organization) return Response.json({ error: 'Workspace not found' }, { status: 404 });

      const [users, employees, jobStatus, recentJobs, recentShifts, hours, formCount, pendingLeave] = await Promise.all([
        svc.entities.User.filter({ organization_id: organizationId }, '-created_date', 200).catch(() => []),
        svc.entities.Employee.filter({ organization_id: organizationId }, 'full_name', 200).catch(() => []),
        svc.entities.Job.aggregate({ query: { organization_id: organizationId }, groupBy: 'status' }).catch(() => ({ rows: [] })),
        svc.entities.Job.filter({ organization_id: organizationId }, '-created_date', 12).catch(() => []),
        svc.entities.TimeEntry.filter({ organization_id: organizationId }, '-clock_in', 12).catch(() => []),
        svc.entities.TimeEntry.aggregate({ query: { organization_id: organizationId }, sum: ['total_hours'] }).catch(() => ({ rows: [] })),
        svc.entities.FormTemplate.count({ organization_id: organizationId }).catch(() => 0),
        svc.entities.LeaveRequest.count({ organization_id: organizationId, status: 'pending' }).catch(() => 0),
      ]);

      const staff = listItems(employees);
      const accounts = listItems(users);
      const known = new Set(accounts.map((row: any) => normalizeEmail(row.email)));
      const invited = (organization.pending_invites || [])
        .map((invite: any) => normalizeEmail(invite?.email))
        .filter((email: string) => email && !known.has(email));

      const subscription = await stripeSubscription(String(organization.stripe_subscription_id || ''));

      return Response.json({
        workspace: {
          ...tenantView(organization, staff.length),
          description: organization.description || '',
          legal_name: organization.legal_name || '',
          business_id: organization.business_id || '',
          industry: organization.industry || '',
          phone: organization.phone || '',
          email: organization.email || '',
          website: organization.website || '',
          address: organization.address || '',
          timezone: organization.timezone || '',
          logo: organization.logo || '',
          stripe_customer_id: organization.stripe_customer_id || '',
          stripe_subscription_id: organization.stripe_subscription_id || '',
          has_billing_account: !!organization.stripe_customer_id,
        },
        subscription,
        people: {
          total: staff.length + invited.length,
          accounts: accounts.length,
          invited: invited.length,
          admins: staff.filter((row: any) => row.role === 'admin').length,
          members: staff.slice(0, 60).map((row: any) => ({
            id: row.id,
            email: row.email || '',
            full_name: row.full_name || row.email || '',
            role: row.role || 'user',
            job_title: row.job_title || '',
            user_level: row.user_level || '',
          })),
        },
        jobs: {
          total: (jobStatus?.rows || []).reduce((sum: number, row: any) => sum + (Number(row.count) || 0), 0),
          by_status: (jobStatus?.rows || []).map((row: any) => ({ status: row.status || 'unknown', count: Number(row.count) || 0 })),
          recent: listItems(recentJobs).map((row: any) => ({
            id: row.id,
            job_number: row.job_number || '',
            title: row.title || '',
            client_name: row.client_name || '',
            status: row.status || '',
            priority: row.priority || '',
            created_date: row.created_date || null,
          })),
        },
        shifts: {
          total_hours: Math.round(sumField(hours?.rows || [], 'sum_total_hours') * 10) / 10,
          recent: listItems(recentShifts).map((row: any) => ({
            id: row.id,
            employee_name: row.employee_name || row.employee_email || '',
            job_title: row.job_title || '',
            clock_in: row.clock_in || null,
            clock_out: row.clock_out || null,
            total_hours: row.total_hours ?? null,
            status: row.status || '',
          })),
        },
        counts: {
          forms: formCount || 0,
          pending_leave: pendingLeave || 0,
        },
      });
    }

    const filter = String(body.filter || 'all');
    const search = String(body.search || '').slice(0, 120);

    const [statusRows, seatsInUse, trialsEndingSoon, seatRows, organizations] = await Promise.all([
      svc.entities.Organization.aggregate({ query: {}, groupBy: 'plan_status' }),
      svc.entities.Employee.count({}),
      svc.entities.Organization.count({
        plan_status: 'trial',
        trial_ends_at: { $lte: new Date(Date.now() + TRIAL_SOON_DAYS * DAY_MS).toISOString() },
      }),
      svc.entities.Employee.aggregate({ query: {}, groupBy: 'organization_id' }),
      svc.entities.Organization.filter(buildQuery(filter, search), { sort: '-created_date', limit: 500 }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const row of statusRows?.rows || []) {
      statusCounts[String(row.plan_status || 'trial')] = Number(row.count) || 0;
    }

    const seatCounts = new Map<string, number>();
    for (const row of seatRows?.rows || []) {
      if (row?.organization_id) seatCounts.set(String(row.organization_id), Number(row.count) || 0);
    }

    const tenants = listItems(organizations).map((organization: any) =>
      tenantView(organization, seatCounts.get(organization.id) || 0));

    return Response.json({
      generated_at: new Date().toISOString(),
      metrics: {
        total: Object.values(statusCounts).reduce((sum, value) => sum + value, 0),
        active: statusCounts.active || 0,
        trial: statusCounts.trial || 0,
        past_due: statusCounts.past_due || 0,
        canceled: statusCounts.canceled || 0,
        trials_ending_soon: trialsEndingSoon,
        seats_in_use: seatsInUse,
      },
      tenants,
    });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Request failed' }, { status: 500 });
  }
}