import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Crosshair, MapPin, X } from 'lucide-react';
import { toast } from 'sonner';
import { saveOrgSettings } from '@/lib/orgSettings';
import { coordinate } from '@/lib/geo';
import { logAudit } from '@/lib/auditLog';

const RADIUS_OPTIONS = ['50', '100', '150', '250', '500', '1000'];

// Admin rules for starting a shift: a job must be picked, and clock-in can be
// locked to the workspace site.
export default function ClockInRulesCard({ orgId, settings, canEdit, actorEmail }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(null);
  const [label, setLabel] = useState(settings.geofence_label || '');

  useEffect(() => {
    setLabel(settings.geofence_label || '');
  }, [settings.geofence_label]);

  const save = async (patch, description) => {
    setSaving(Object.keys(patch)[0]);
    try {
      await saveOrgSettings(base44, orgId, patch);
      await logAudit(orgId, {
        category: 'security',
        action: 'setting_changed',
        detail: description,
        actor_email: actorEmail,
      });
      queryClient.invalidateQueries({ queryKey: ['my-org', orgId] });
      toast.success('Setting saved');
    } catch {
      toast.error('Could not save setting');
    }
    setSaving(null);
  };

  const hasSite = coordinate(settings.geofence_lat) !== null && coordinate(settings.geofence_lng) !== null;

  const captureLocation = () => {
    if (!navigator.geolocation) {
      toast.error('This device cannot share a location');
      return;
    }
    setSaving('capture');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setSaving(null);
        save(
          {
            geofence_lat: position.coords.latitude,
            geofence_lng: position.coords.longitude,
            geofence_enabled: true,
          },
          'Clock-in site set to the admin device location',
        );
      },
      () => {
        setSaving(null);
        toast.error('Could not read this device location');
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <MapPin className="h-5 w-5 text-primary" /> Clock-in Rules
        </CardTitle>
        <CardDescription>What a field worker must do before a shift can start</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label>Require a job before clock-in</Label>
            <p className="text-xs text-muted-foreground mt-0.5">
              Employees must pick the job they are working on, from their assigned jobs or jobs open to everyone
            </p>
          </div>
          <Switch
            checked={settings.require_job_clockin !== false}
            disabled={!canEdit || saving === 'require_job_clockin'}
            onCheckedChange={(value) =>
              save({ require_job_clockin: value }, `Require a job before clock-in set to ${value ? 'on' : 'off'}`)
            }
          />
        </div>

        <div className="border-t border-border pt-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label>Only allow clock-in at the work site</Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                Employees outside the site radius cannot clock in
              </p>
            </div>
            <Switch
              checked={!!settings.geofence_enabled}
              disabled={!canEdit || !hasSite || saving === 'geofence_enabled'}
              onCheckedChange={(value) =>
                save({ geofence_enabled: value }, `Work site clock-in set to ${value ? 'on' : 'off'}`)
              }
            />
          </div>

          <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Site name</Label>
              <Input
                value={label}
                placeholder="e.g. Yard, Depot, Main site"
                disabled={!canEdit}
                onChange={(event) => setLabel(event.target.value)}
                onBlur={() => {
                  if ((settings.geofence_label || '') === label) return;
                  save({ geofence_label: label }, 'Clock-in site name updated');
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs">Allowed distance</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {hasSite ? `${Number(settings.geofence_lat).toFixed(5)}, ${Number(settings.geofence_lng).toFixed(5)}` : 'No site location set yet'}
                </p>
              </div>
              <Select
                value={String(Number(settings.geofence_radius_m) || 150)}
                onValueChange={(value) => save({ geofence_radius_m: Number(value) }, `Clock-in site radius set to ${value} m`)}
                disabled={!canEdit}
              >
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RADIUS_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>{option} m</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={!canEdit || saving === 'capture'}
                onClick={captureLocation}
              >
                <Crosshair className="h-3.5 w-3.5" />
                {saving === 'capture' ? 'Reading location...' : 'Set to my current location'}
              </Button>
              {hasSite && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 text-destructive hover:text-destructive"
                  disabled={!canEdit}
                  onClick={() =>
                    save(
                      { geofence_enabled: false, geofence_lat: null, geofence_lng: null },
                      'Clock-in site cleared',
                    )
                  }
                >
                  <X className="h-3.5 w-3.5" /> Remove site
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Stand at the site entrance when you set the location, so the radius is measured from the right place.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}