import { readAll } from './pagination.ts';
export const MANAGER_ROLES = new Set(['admin', 'operations_manager', 'supervisor']);
export const normalizeEmail = (value: any) => String(value || '').trim().toLowerCase();
export const accessError = (message = 'Workspace access has been revoked', status = 403) => Object.assign(new Error(message), {status});
export async function requireMembership(svc: any, user: any) {
 if (!user?.id || !user?.email || !user?.organization_id) throw accessError('Authentication required', 401);
 const org = await svc.entities.Organization.get(user.organization_id);
 const records = await readAll(svc.entities.Employee, {organization_id: user.organization_id, email: normalizeEmail(user.email)});
 if (records.some((r: any) => r.is_active === false)) throw accessError();
 if (!org || !(normalizeEmail(org.owner_email) === normalizeEmail(user.email) ||
  (org.member_emails || []).some((e: any) => normalizeEmail(e) === normalizeEmail(user.email)) || records.length)) throw accessError();
 return org;
}
export async function resolveEmployeeAccount(svc: any, orgId: string, email: string, entry: any) {
 const matches = (u: any) => u && u.organization_id === orgId && normalizeEmail(u.email) === email;
 if (entry?.user_id) {
  const linked = await svc.entities.User.get(entry.user_id).catch(() => null);
  if (matches(linked)) return linked;
 }
 // User has a dedicated array/offset endpoint, not entities/User/v2/list.
 // Two exact matches are enough to detect an ambiguous account without a global scan.
 const result = await svc.entities.User.filter({organization_id: orgId, email}, 'id', 2);
 if (!Array.isArray(result)) throw accessError('Could not verify the employee account', 502);
 const accounts = result.filter(matches);
 if (accounts.length > 1) throw accessError('Ambiguous employee account');
 return accounts[0] || null;
}
export async function mergeCustomFields(svc: any, orgId: string, existing: any, supplied: any, manager: boolean) {
 if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied)) throw accessError('Invalid custom fields', 400);
 const definitions = await readAll(svc.entities.ProfileField, {organization_id: orgId});
 const result = {...(existing || {})};
 for (const [key,value] of Object.entries(supplied)) {
  if (['__proto__','constructor','prototype'].includes(key)) continue;
  const field = definitions.find((f: any) => f.key === key);
  if (field && (manager || !field.admin_only)) result[key] = value;
 }
 return result;
}
