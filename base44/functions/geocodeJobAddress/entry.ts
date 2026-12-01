import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { requireMembership, MANAGER_ROLES } from '../../shared/membership.ts';

const cache = new Map<string, { at: number; matches: any[] }>();
let nextSearchAt = 0;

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
    const address = String(body.address || '').trim();
    if (address.length < 8 || address.length > 300) return Response.json({error:'Enter a full street address, town and country'}, {status:400});
    const key = user.organization_id + ':' + address.toLowerCase();
    const saved = cache.get(key);
    if (saved && Date.now() - saved.at < 3600000) return Response.json({matches:saved.matches});
    if (Date.now() < nextSearchAt) return Response.json({error:'Please wait a moment before searching again'}, {status:429});
    nextSearchAt = Date.now() + 1500;
    const url = new URL('https://photon.komoot.io/api/');
    url.searchParams.set('q', address); url.searchParams.set('limit', '5'); url.searchParams.set('lang', 'en');
    const response = await fetch(url, { headers: { Accept:'application/json' }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) return Response.json({error:'Address lookup is temporarily unavailable. Please try again later.'}, {status:503});
    const data: any = await response.json();
    const matches = (Array.isArray(data.features) ? data.features : []).flatMap((feature: any) => {
      const coords = feature.geometry?.coordinates, p = feature.properties || {};
      if (!Array.isArray(coords) || !Number.isFinite(coords[0]) || !Number.isFinite(coords[1])
        || Math.abs(coords[0]) > 180 || Math.abs(coords[1]) > 90) return [];
      const street = [p.housenumber, p.street].filter(Boolean).join(' ');
      const label = [...new Set([p.name, street, p.district, p.city || p.town || p.village, p.postcode, p.state, p.country].filter(Boolean))].join(', ');
      return label ? [{ label, lat:coords[1], lng:coords[0] }] : [];
    }).slice(0,5);
    if (cache.size >= 200) cache.delete(cache.keys().next().value);
    cache.set(key, {at:Date.now(), matches});
    return Response.json({matches});
  } catch (error: any) {
    return Response.json({error:error.status ? error.message : 'Could not look up this address. Please try again.'}, {status:error.status || 503});
  }
}
