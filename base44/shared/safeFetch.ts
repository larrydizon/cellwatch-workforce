// Guarded outbound fetching for website addresses supplied by users.
// The host is resolved first and loopback, private, link-local, carrier-grade
// NAT and cloud-metadata addresses are refused; every redirect hop is checked
// again before the server follows it, so a public link cannot bounce the
// request onto an internal service.

const MAX_REDIRECTS = 3;
const PRIVATE_MESSAGE = 'Only public website addresses can be added';
const BLOCKED_HOSTS = new Set(['localhost', 'metadata', 'metadata.google.internal', 'instance-data']);
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa'];

export function isPrivateAddress(address: string): boolean {
  const value = String(address || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!value) return true;
  if (value.includes(':')) {
    if (value === '::' || value === '::1') return true;
    if (/^f[cd]/.test(value)) return true;          // unique-local fc00::/7
    if (/^fe[89ab]/.test(value)) return true;       // link-local fe80::/10
    const mapped = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    return mapped ? isPrivateAddress(mapped[1]) : false;
  }
  const parts = value.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [first, second] = parts;
  if (first === 0 || first === 10 || first === 127) return true;
  if (first === 169 && second === 254) return true;                     // link-local, incl. 169.254.169.254
  if (first === 172 && second >= 16 && second <= 31) return true;       // RFC 1918
  if (first === 192 && second === 168) return true;                     // RFC 1918
  if (first === 100 && second >= 64 && second <= 127) return true;      // carrier-grade NAT
  return first >= 224;                                                  // multicast / reserved
}

async function lookupHost(host: string): Promise<string[]> {
  const runtimeDns = (globalThis as any).Deno?.resolveDns;
  if (typeof runtimeDns === 'function') {
    const [v4, v6] = await Promise.all([
      runtimeDns(host, 'A').catch(() => []),
      runtimeDns(host, 'AAAA').catch(() => []),
    ]);
    const addresses = [...(v4 || []), ...(v6 || [])].filter(Boolean);
    if (addresses.length) return addresses;
  }
  const addresses: string[] = [];
  for (const type of ['A', 'AAAA']) {
    const response = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
      { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) },
    ).catch(() => null);
    if (!response?.ok) continue;
    const payload: any = await response.json().catch(() => null);
    for (const answer of payload?.Answer || []) {
      if (typeof answer?.data === 'string') addresses.push(answer.data);
    }
  }
  return addresses;
}

export async function resolvePublicUrl(rawUrl: string): Promise<URL> {
  let target: URL;
  try {
    target = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('That link is not a valid website address');
  }
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('Only http and https links can be added');
  if (target.username || target.password) throw new Error(PRIVATE_MESSAGE);
  const host = target.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) throw new Error(PRIVATE_MESSAGE);
  if (BLOCKED_HOSTS.has(host) || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    throw new Error(PRIVATE_MESSAGE);
  }
  const isLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
  if (isLiteral) {
    if (isPrivateAddress(host)) throw new Error(PRIVATE_MESSAGE);
    return target;
  }
  const addresses = await lookupHost(host);
  if (!addresses.length) throw new Error('That website address could not be found');
  if (addresses.some((address) => isPrivateAddress(address))) throw new Error(PRIVATE_MESSAGE);
  return target;
}

export async function fetchPublicPage(rawUrl: string, timeoutMs = 15000): Promise<Response> {
  let target = await resolvePublicUrl(rawUrl);
  let response: Response | null = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    response = await fetch(target.toString(), {
      headers: { 'User-Agent': 'CellwatchAssistant/1.0 (+company knowledge import)' },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const location = response.status >= 300 && response.status < 400
      ? response.headers.get('location')
      : null;
    if (!location) return response;
    target = await resolvePublicUrl(new URL(location, target).toString());
  }
  return response as Response;
}