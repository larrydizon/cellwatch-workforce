import { coordinate, distanceMetres } from './geo.js';

export const ARRIVAL_DWELL_MS = 20000;
export const ARRIVAL_FRESH_MS = 30000;

export function jobArrivalSite(job) {
  const lat = coordinate(job?.arrival_lat), lng = coordinate(job?.arrival_lng);
  const radius = Number(job?.arrival_radius_m || 150);
  if (!job?.arrival_prompt_enabled || lat === null || lng === null
    || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !Number.isFinite(radius) || radius < 25 || radius > 5000) return null;
  return { lat, lng, radius };
}

export function arrivalCandidates(jobs, email) {
  return jobs.filter(job => jobArrivalSite(job)
    && !['completed', 'cancelled', 'invoiced'].includes(job.status)
    && (job.assigned_workers || []).some(value => String(value).toLowerCase() === String(email || '').toLowerCase()));
}

// Require a fresh, sufficiently accurate fix and an uninterrupted stay in the area.
export function arrivalMatches(jobs, point, since, now = Date.now()) {
  const next = {}, ready = [];
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)
    || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180 || !Number.isFinite(point.capturedAt)
    || now - point.capturedAt > ARRIVAL_FRESH_MS || now < point.capturedAt) return { since: next, ready };
  for (const job of jobs) {
    const site = jobArrivalSite(job);
    if (!site || !Number.isFinite(point.accuracy) || point.accuracy > site.radius
      || distanceMetres(point, site) + point.accuracy > site.radius) continue;
    next[job.id] = since[job.id] ?? now;
    if (now - next[job.id] >= ARRIVAL_DWELL_MS) ready.push(job);
  }
  return { since: next, ready };
}
