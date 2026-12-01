// Clock-in site enforcement, shared by the time-entry command handler.

export type ClockInSite = { lat: number; lng: number; radius: number; label: string };

export function distanceMetres(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// A stored coordinate, or null when the admin has not set one yet.
function coordinate(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function clockInSite(settings: any): ClockInSite | null {
  if (!settings?.geofence_enabled) return null;
  const lat = coordinate(settings.geofence_lat);
  const lng = coordinate(settings.geofence_lng);
  if (lat === null || lng === null) return null;
  const radius = Number(settings.geofence_radius_m);
  return {
    lat,
    lng,
    radius: Number.isFinite(radius) && radius > 0 ? radius : 150,
    label: String(settings.geofence_label || 'the work site'),
  };
}

// Returns the message to show the employee, or null when they may clock in.
export function clockInSiteError(settings: any, lat: unknown, lng: unknown): string | null {
  const site = clockInSite(settings);
  if (!site) return null;
  const pointLat = coordinate(lat);
  const pointLng = coordinate(lng);
  if (pointLat === null || pointLng === null) {
    return `Turn on location access so we can confirm you are at ${site.label}`;
  }
  const metres = distanceMetres(pointLat, pointLng, site.lat, site.lng);
  if (metres <= site.radius) return null;
  return `You are ${Math.round(metres)} m from ${site.label}. Clock in within ${site.radius} m of the site.`;
}