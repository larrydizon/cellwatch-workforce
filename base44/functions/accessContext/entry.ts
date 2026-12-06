import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { isPlatformOwner } from '../../shared/platformOwner.ts';

// Returns only the caller's own effective platform privileges. It exposes no
// allowlist values and grants nothing based on client-supplied data.
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    if (!user?.email) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }
    const platformOwner = isPlatformOwner(user);
    return Response.json({
      is_platform_owner: platformOwner,
      full_company_access: platformOwner,
      can_manage_subscribers: platformOwner,
    });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Could not resolve access' }, { status: 500 });
  }
}
