import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { requireMembership, MANAGER_ROLES } from '../../shared/membership.ts';
import { cleanAddress, geocodeAddress } from '../../shared/geocode.ts';

export default async function(req: Request): Promise<Response> {
  try {
    const client = createClientFromRequest(req);
    const user: any = await client.auth.me().catch(() => null);
    if (!user?.organization_id) return Response.json({error:'Authentication required'}, {status:401});
    if (!MANAGER_ROLES.has(user.role)) return Response.json({error:'Manager access required'}, {status:403});
    await requireMembership(client.asServiceRole, user);
    const body: any = await req.json().catch(() => ({}));
    if (!body.job_id) return Response.json({error:'Job is required'}, {status:400});
    const job = await client.asServiceRole.entities.Job.get(body.job_id).catch((error: any) =>
      error.status === 404 ? null : Promise.reject(error));
    if (!job || job.organization_id !== user.organization_id) return Response.json({error:'Job not found'}, {status:404});
    const address = cleanAddress(body.address);
    if (address.length < 8 || address.length > 300) return Response.json({error:'Enter a full street address, town and country'}, {status:400});
    const matches = await geocodeAddress(address, user.organization_id + ':job');
    return Response.json({matches});
  } catch (error: any) {
    return Response.json({error:error.status ? error.message : 'Could not look up this address. Please try again.'}, {status:error.status || 503});
  }
}