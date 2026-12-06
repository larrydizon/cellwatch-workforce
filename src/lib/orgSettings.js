// Organization-level operational settings, stored on the Organization record.
// Every toggle on the Settings page reads and writes one of these keys.
import { runOrganizationCommand } from './organizations';
import { isModuleEnabled } from './modules';

export const DEFAULT_ORG_SETTINGS = {
  capture_gps: true,
  tracking_interval_ms: 0,
  overtime_alerts: true,
  late_clockin_alerts: true,
  missed_clockout_alerts: true,
  in_app_notifications: true,
  email_notifications: true,
  daily_report_default: false,
  // Clock-in rules — a job must be picked, and clock-in can be locked to a site
  require_job_clockin: true,
  geofence_enabled: false,
  geofence_label: '',
  geofence_lat: null,
  geofence_lng: null,
  geofence_radius_m: 150,
  // Office / remote presence checks — separate from field GPS tracking
  presence_checks_enabled: false,
  presence_camera: true,
  presence_location: true,
  presence_device: true,
  presence_interval_ms: 900000,
};

export function orgSettings(org, fullAccess = false) {
  const settings = { ...DEFAULT_ORG_SETTINGS, ...(org?.settings || {}) };
  if (!isModuleEnabled(org, 'gps', fullAccess)) {
    settings.capture_gps = false;
    settings.geofence_enabled = false;
    settings.tracking_interval_ms = 0;
  }
  return settings;
}

export async function saveOrgSettings(base44, orgId, patch) {
  const org = await base44.entities.Organization.get(orgId);
  const merged = { ...(org.settings || {}), ...patch };
  await runOrganizationCommand('update', { changes: { settings: merged } });
  return merged;
}