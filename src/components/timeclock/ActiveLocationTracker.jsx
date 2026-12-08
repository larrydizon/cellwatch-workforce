import React, { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useLocationConsent } from '@/lib/LocationConsentContext';
import useLocationTrail from '@/hooks/useLocationTrail';

export default function ActiveLocationTracker({ user, orgState, gpsEnabled }) {
  const { consentGiven } = useLocationConsent();
  const queryClient = useQueryClient();
  const intervalMs = Number(orgState?.settings?.tracking_interval_ms) || 0;

  const { data: activeEntry } = useQuery({
    queryKey: ['active-time-entry', user?.email],
    queryFn: async () => {
      const rows = await base44.entities.TimeEntry.filter(
        { employee_email: user.email, status: 'active' },
        { sort: '-created_date', limit: 1 }
      );
      return rows.items?.[0] || null;
    },
    enabled: !!user?.email,
    refetchInterval: 30000,
  });

  const { lastPointAt } = useLocationTrail({
    enabled: gpsEnabled && consentGiven && !!orgState?.settings?.capture_gps && intervalMs > 0 && !!activeEntry,
    entryId: activeEntry?.id,
    intervalMs,
  });

  useEffect(() => {
    if (!lastPointAt || !activeEntry?.id) return;
    queryClient.invalidateQueries({ queryKey: ['trail-count', activeEntry.id] });
    queryClient.invalidateQueries({ queryKey: ['location-points'] });
  }, [lastPointAt, activeEntry?.id, queryClient]);

  return null;
}
