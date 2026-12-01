import { isPlatformOwner } from './platformOwner.ts';
import { requireMembership, MANAGER_ROLES, accessError } from './membership.ts';
export async function maintenanceScope(svc: any, user: any) {
 if (!user?.email) throw accessError('Authentication required', 401);
 if (await isPlatformOwner(user)) return {};
 if (!MANAGER_ROLES.has(user.role)) throw accessError('Manager access required');
 await requireMembership(svc, user);
 return {organization_id: user.organization_id};
}
