import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';

export default function JobArrivalSettings({ job }) {
  const [enabled, setEnabled] = useState(!!job.arrival_prompt_enabled);
  const [lat, setLat] = useState(job.arrival_lat ?? '');
  const [lng, setLng] = useState(job.arrival_lng ?? '');
  const [radius, setRadius] = useState(job.arrival_radius_m || 150);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const latitude = lat === '' ? NaN : Number(lat), longitude = lng === '' ? NaN : Number(lng), metres = Number(radius);
      if (enabled && (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude)
        || Math.abs(longitude) > 180 || !Number.isFinite(metres) || metres < 25 || metres > 5000)) {
        throw new Error('Enter valid coordinates and a radius between 25 and 5,000 metres.');
      }
      return base44.entities.Job.update(job.id, { arrival_prompt_enabled: enabled,
        ...(enabled ? { arrival_lat: latitude, arrival_lng: longitude, arrival_radius_m: metres } : {}) });
    },
    onSuccess: () => {
      for (const key of ['jobs', 'timeclock-jobs', 'admin-clock-jobs']) queryClient.invalidateQueries({ queryKey: [key] });
      toast.success('Arrival prompt settings saved');
    },
    onError: error => toast.error(error.message || 'Could not save arrival settings'),
  });
  return (
    <div className="border-t border-border pt-4 space-y-3">
      <Label className="flex items-center justify-between gap-3">Arrival clock-in prompt<Switch checked={enabled} onCheckedChange={setEnabled} /></Label>
      <p className="text-xs text-muted-foreground">Assigned employees can opt in on the Time Clock page. Requires a 20-second stay and a tap to confirm. Works while the page is visible.</p>
      {enabled && <div className="space-y-2">
        <Label>Site latitude<Input type="number" step="any" value={lat} onChange={e => setLat(e.target.value)} placeholder="-36.8485" /></Label>
        <Label>Site longitude<Input type="number" step="any" value={lng} onChange={e => setLng(e.target.value)} placeholder="174.7633" /></Label>
        <Label>Radius (metres)<Input type="number" min="25" max="5000" value={radius} onChange={e => setRadius(Number(e.target.value))} /></Label>
        <p className="text-xs text-muted-foreground">Use the site's GPS coordinates. The street address alone does not set its location.</p>
      </div>}
      <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save arrival settings'}</Button>
    </div>
  );
}
