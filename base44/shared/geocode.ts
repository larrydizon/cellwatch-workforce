// Address lookup shared by the job-address picker and the manual clock-in
// location fallback, so both use one cache and one upstream service.

const cache = new Map<string, { at: number; matches: any[] }>();
let nextSearchAt = 0;

function lookupError(message: string, status: number) {
  const error: any = new Error(message);
  error.status = status;
  return error;
}

export function cleanAddress(value: unknown): string {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

export async function geocodeAddress(address: string, cacheKey: string): Promise<any[]> {
  const key = cacheKey + ':' + address.toLowerCase();
  const saved = cache.get(key);
  if (saved && Date.now() - saved.at < 3600000) return saved.matches;

  if (Date.now() < nextSearchAt) throw lookupError('Please wait a moment before searching again', 429);
  nextSearchAt = Date.now() + 1500;

  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', address);
  url.searchParams.set('limit', '5');
  url.searchParams.set('lang', 'en');

  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw lookupError('Address lookup is temporarily unavailable. Please try again later.', 503);

  const data: any = await response.json();
  const matches = (Array.isArray(data.features) ? data.features : []).flatMap((feature: any) => {
    const coords = feature.geometry?.coordinates;
    const p = feature.properties || {};
    if (!Array.isArray(coords) || !Number.isFinite(coords[0]) || !Number.isFinite(coords[1])
      || Math.abs(coords[0]) > 180 || Math.abs(coords[1]) > 90) return [];
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const label = [...new Set([p.name, street, p.district, p.city || p.town || p.village, p.postcode, p.state, p.country].filter(Boolean))].join(', ');
    return label ? [{ label, lat: coords[1], lng: coords[0] }] : [];
  }).slice(0, 5);

  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), matches });
  return matches;
}