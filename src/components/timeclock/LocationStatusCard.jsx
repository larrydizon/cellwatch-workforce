import React from 'react';
import { Button } from '@/components/ui/button';
import { MapPin, MapPinOff, Loader2, CheckCircle2 } from 'lucide-react';
import LocationMapLink from './LocationMapLink';

// Explains the workspace GPS rule to the employee before they clock in: the
// device position is preferred, and a manual location is the fallback.
export default function LocationStatusCard({ consentGiven, position, error, onEnableTracking, onRetry, busy }) {
  if (!consentGiven) {
    return (
      <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 flex items-start gap-3">
        <MapPinOff className="h-5 w-5 text-warning flex-shrink-0 mt-0.5" />
        <div className="flex-1 space-y-2">
          <p className="text-sm font-medium">Location is off for your account</p>
          <p className="text-xs text-muted-foreground">
            Your workspace records a location on every clock-in. Turn on device location so it is captured for you.
            If you leave it off, you will type your location in each time you clock in.
          </p>
          <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={onEnableTracking} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
            Turn on location
          </Button>
        </div>
      </div>
    );
  }

  const ok = !!position && !error;
  return (
    <div className={`rounded-xl border p-4 flex items-start gap-3 ${ok ? 'border-success/20 bg-success/5' : 'border-warning/30 bg-warning/10'}`}>
      {ok
        ? <CheckCircle2 className="h-5 w-5 text-success flex-shrink-0 mt-0.5" />
        : <MapPinOff className="h-5 w-5 text-warning flex-shrink-0 mt-0.5" />}
      <div className="flex-1 space-y-2">
        <p className="text-sm font-medium">
          {ok ? 'Device location is on' : 'Device location is unavailable'}
        </p>
        <p className="text-xs text-muted-foreground">
          {ok
            ? 'Your clock-in will record where you are.'
            : 'Turn on location services for this app and retry. If it still fails, you will enter your location manually to clock in.'}
        </p>
        {ok && <LocationMapLink lat={position.lat} lng={position.lng} />}
        {!ok && (
          <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={onRetry} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}