import { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';

export default function useLocationTrail({ enabled, entryId, intervalMs }) {
  const [lastPointAt, setLastPointAt] = useState(null);
  const busyRef = useRef(false);
  const lastCaptureRef = useRef(0);

  useEffect(() => {
    const frequency = Math.max(5000, Number(intervalMs) || 0);
    if (!enabled || !entryId || !intervalMs || !navigator.geolocation) return undefined;
    let cancelled = false;

    const capture = (force = false) => {
      if (busyRef.current) return;
      if (!force && Date.now() - lastCaptureRef.current < frequency * 0.8) return;
      busyRef.current = true;
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            await base44.functions.invoke('locationCommand', {
              action: 'record',
              entry_id: entryId,
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              accuracy: position.coords.accuracy,
            });
            lastCaptureRef.current = Date.now();
            if (!cancelled) setLastPointAt(new Date().toISOString());
          } catch {
            // The server remains the authority for consent and active-shift checks.
          } finally {
            busyRef.current = false;
          }
        },
        () => { busyRef.current = false; },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
      );
    };

    const captureWhenVisible = () => {
      if (document.visibilityState === 'visible') capture(true);
    };

    capture(true);
    const timer = window.setInterval(() => capture(false), frequency);
    document.addEventListener('visibilitychange', captureWhenVisible);
    window.addEventListener('focus', captureWhenVisible);
    window.addEventListener('pageshow', captureWhenVisible);
    window.addEventListener('online', captureWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', captureWhenVisible);
      window.removeEventListener('focus', captureWhenVisible);
      window.removeEventListener('pageshow', captureWhenVisible);
      window.removeEventListener('online', captureWhenVisible);
    };
  }, [enabled, entryId, intervalMs]);

  return { lastPointAt };
}
