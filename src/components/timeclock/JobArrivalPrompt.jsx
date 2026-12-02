import React, { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { useLocationConsent } from '@/lib/LocationConsentContext';
import useJobArrival from '@/hooks/useJobArrival';

export default function JobArrivalPrompt({ jobs, email, active, busy, onClockIn }) {
  const [enabled, setEnabled] = useState(false);
  const { consentGiven } = useLocationConsent();
  const arrival = useJobArrival({ jobs, email, enabled: enabled && consentGiven && !active });
  const attempted = useRef('');
  useEffect(() => {
    if (!enabled) attempted.current = '';
    if (enabled && !active && !busy && arrival.ready.length === 1 && attempted.current !== arrival.ready[0].id) {
      attempted.current = arrival.ready[0].id;
      onClockIn(arrival.ready[0].id);
    }
  }, [enabled, active, busy, arrival.ready, onClockIn]);
  if (active || !arrival.available) return null;
  return (
    <div className="rounded-xl border border-success/30 bg-success/5 p-4 space-y-3">
      <p className="font-semibold">Assigned job arrival</p>
      <p className="text-xs text-muted-foreground">
        Check your location while this page is visible. After 20 seconds inside an assigned job's radius,
        you will be clocked in automatically and prompted to complete your pre-start. If job areas overlap, choose a job. Checking stops when you leave this page or start your shift.
      </p>
      {!consentGiven ? <p className="text-sm">Enable location consent to use arrival prompts.</p> : (
        <Button variant="outline" onClick={() => setEnabled(value => !value)}>
          {enabled ? 'Stop auto clock-in' : 'Enable auto clock-in'}
        </Button>
      )}
      {arrival.error && <p role="alert" className="text-sm text-destructive">{arrival.error}</p>}
      {enabled && !arrival.error && !arrival.ready.length && <p className="text-xs text-muted-foreground">Waiting for a fresh, accurate location inside an assigned job's radius.</p>}
      {enabled && arrival.ready.length > 0 && (
        <div className="space-y-2" role="status">
          <p className="text-sm font-medium">{arrival.ready.length > 1 ? 'Job areas overlap—choose where you are working.' : "You have arrived. If automatic clock-in did not complete, use the button below to retry."}</p>
          {arrival.ready.map(job => (
            <Button key={job.id} disabled={busy} className="w-full bg-success text-success-foreground hover:bg-success/90"
              onClick={() => onClockIn(job.id)}>
              Clock in · {job.title}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
