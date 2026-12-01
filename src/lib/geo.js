// Great-circle distance in metres between two { lat, lng } points.
export function distanceMetres(from, to) {
  if (!from || !to) return null;
  const toRad = (value) => (Number(value) * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// A stored coordinate, or null when the admin has not set one yet.
export function coordinate(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// The workspace clock-in site, when the admin has switched the geofence on.
export function clockInSite(settings) {
  if (!settings?.geofence_enabled) return null;
  const lat = coordinate(settings.geofence_lat);
  const lng = coordinate(settings.geofence_lng);
  if (lat === null || lng === null) return null;
  const radius = Number(settings.geofence_radius_m);
  return {
    lat,
    lng,
    radius: Number.isFinite(radius) && radius > 0 ? radius : 150,
    label: settings.geofence_label || 'the work site',
  };
}