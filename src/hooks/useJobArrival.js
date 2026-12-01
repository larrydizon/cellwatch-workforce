import { useEffect, useMemo, useState } from 'react';
import { arrivalCandidates, arrivalMatches } from '@/lib/jobArrival';

export default function useJobArrival({ jobs, email, enabled }) {
  const candidates = useMemo(() => arrivalCandidates(jobs, email), [jobs, email]);
  const [result, setResult] = useState({ ready: [], point: null, error: '' });
  useEffect(() => {
    setResult({ ready: [], point: null, error: '' });
    if (!enabled || !candidates.length) return;
    if (!navigator.geolocation) {
      setResult({ ready: [], point: null, error: 'Location is unavailable on this device.' });
      return;
    }
    let watcher = null, timer = null, point = null, since = {};
    const stop = () => {
      if (watcher !== null) navigator.geolocation.clearWatch(watcher);
      if (timer !== null) clearInterval(timer);
      watcher = null; timer = null; point = null; since = {};
      setResult({ ready: [], point: null, error: '' });
    };
    const check = () => {
      if (!point) return;
      const match = arrivalMatches(candidates, point, since);
      since = match.since;
      setResult({ ready: match.ready, point, error: '' });
    };
    const start = () => {
      stop();
      if (document.hidden) return;
      watcher = navigator.geolocation.watchPosition(position => {
        // Discard dwell time if the browser stopped supplying fresh fixes.
        if (point && Date.now() - point.capturedAt > 30000) since = {};
        point = { lat: position.coords.latitude, lng: position.coords.longitude,
          accuracy: position.coords.accuracy, capturedAt: position.timestamp };
        check();
      }, () => {
        point = null; since = {};
        setResult({ ready: [], point: null, error: 'Allow location access to detect your arrival.' });
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
      timer = setInterval(check, 1000);
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => { stop(); document.removeEventListener('visibilitychange', start); };
  }, [enabled, candidates]);
  return { ...result, available: candidates.length > 0 };
}
