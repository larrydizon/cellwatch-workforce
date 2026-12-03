import { readAll } from '@/lib/readAll';
import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useOutletContext } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Coffee, LogOut, Play, AlertTriangle, MapPin, CheckCircle2 } from 'lucide-react';
import moment from 'moment';
import { toast } from 'sonner';
import LocationMapLink from '@/components/timeclock/LocationMapLink';
import PreStartFormModal from '@/components/forms/PreStartFormModal';
import AdminClockPanel from '@/components/timeclock/AdminClockPanel';
import DailyReportModal from '@/components/reports/DailyReportModal';
import { runTimeEntryCommand } from '@/lib/timeEntries';
import useOrganization from '@/hooks/useOrganization';
import { useLocationConsent } from '@/lib/LocationConsentContext';
import useLocationTrail from '@/hooks/useLocationTrail';
import usePresenceChecks from '@/hooks/usePresenceChecks';
import ShiftTrackingStatus from '@/components/timeclock/ShiftTrackingStatus';
import { clockInSite, distanceMetres } from '@/lib/geo';
import JobArrivalPrompt from '@/components/timeclock/JobArrivalPrompt';
import LocationStatusCard from '@/components/timeclock/LocationStatusCard';
import ManualLocationDialog from '@/components/timeclock/ManualLocationDialog';
import { jobArrivalSite, ARRIVAL_FRESH_MS } from '@/lib/jobArrival';

export default function TimeClock() {
  const { user } = /** @type {{ user: any }} */ (useOutletContext());
  const { consentGiven, saveConsent } = useLocationConsent();
  const orgState = useOrganization(user);
  const settings = orgState.settings;
  // GPS enforcement is a workspace rule that covers every employee. Consent only
  // decides whether the device position may be read; when it is off, or the device
  // cannot provide a fix, the employee enters their location by hand instead.
  const gpsRequired = !!settings.capture_gps;
  const canUseGps = consentGiven && gpsRequired;
  const trackLocation = canUseGps;
  // The admin can lock clock-in to the workspace site
  const site = clockInSite(settings);
  const [currentTime, setCurrentTime] = useState(moment());
  const [selectedJob, setSelectedJob] = useState('');
  const [jobPickerOpen, setJobPickerOpen] = useState(false);
  const [location, setLocation] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [showManualLocation, setShowManualLocation] = useState(false);
  const [showPreStartForms, setShowPreStartForms] = useState(false);
  const [clockInForms, setClockInForms] = useState([]);
  const [showSafetyForms, setShowSafetyForms] = useState(false);
  const [showDailyReport, setShowDailyReport] = useState(false);
  const clockInPointRef = useRef(null);
  const pendingClockInRef = useRef(null);
  const queryClient = useQueryClient();

  // Live clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(moment()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Get initial location once — the browser permission is only ever requested
  // after the employee has consented.
  useEffect(() => {
    // A site lock or GPS enforcement needs a position even when live tracking is off
    if ((!canUseGps && !site) || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsError('');
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => setGpsError('Device location is unavailable. Turn on location services for this app.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }, [canUseGps, site?.lat, site?.lng]);

  const { data: activeEntry, isLoading: activeEntryLoading } = useQuery({
    queryKey: ['active-time-entry', user?.email],
    queryFn: async () => {
      if (!user?.email) return null;
      const entries = await base44.entities.TimeEntry.filter({ employee_email: user.email, status: 'active' }, '-created_date', 1);
      return entries[0] || null;
    },
    enabled: !!user?.email,
  });

  const { data: allJobs = [] } = useQuery({
    queryKey: ['timeclock-jobs', user?.organization_id],
    queryFn: () => readAll(base44.entities.Job, { organization_id: user.organization_id }, '-created_date'),
    enabled: !!user?.organization_id,
  });

  const statusJobId = activeEntry?.job_id || selectedJob;
  const prestartQuery = useQuery({
    queryKey: ['prestart-status', user?.email, statusJobId],
    queryFn: async () => (await base44.functions.invoke('timeEntryCommand', {action: 'prestart_status', job_id: statusJobId || undefined})).data,
    enabled: !!user?.email && !!statusJobId,
    refetchInterval: 60000,
  });
  const myAssignments = prestartQuery.data?.assignments || [];
  const isAdmin = user?.role === 'admin';

  // Every company job is selectable, with assigned jobs highlighted.
  const jobs = allJobs;
  const isAssignedJob = (job) => (job.assigned_workers || []).some(
    email => String(email).toLowerCase() === String(user?.email || '').toLowerCase()
  );

  const requiredForms = prestartQuery.data?.before || [];
  const safetyForms = activeEntry ? [...requiredForms, ...(prestartQuery.data?.after || [])] : [];
  const promptedEntry = useRef('');
  useEffect(() => {
    if (activeEntry?.id && safetyForms.length && promptedEntry.current !== activeEntry.id) {
      promptedEntry.current = activeEntry.id;
      setShowSafetyForms(true);
    }
  }, [activeEntry?.id, safetyForms.length]);

  const distanceToSite = site && location ? distanceMetres(location, site) : null;
  const outsideSite = !!site && (distanceToSite === null || distanceToSite > site.radius);

  const { data: todayEntries = [] } = useQuery({
    queryKey: ['today-entries', user?.email],
    queryFn: async () => {
      if (!user?.email) return [];
      const entries = await base44.entities.TimeEntry.filter({ employee_email: user.email }, '-created_date', 20);
      return entries.filter(e => moment(e.clock_in).isSame(moment(), 'day'));
    },
    enabled: !!user?.email,
  });

  // Daily report requirement set by an administrator for this employee
  const { data: myDirectoryRecord } = useQuery({
    queryKey: ['my-employee-record', user?.email],
    queryFn: async () => {
      const records = await base44.entities.Employee.filter(
        { organization_id: user.organization_id, email: user.email },
        '-created_date',
        1
      );
      return records[0] || null;
    },
    enabled: !!user?.email && !!user?.organization_id,
  });

  const { data: todayReport } = useQuery({
    queryKey: ['today-daily-report', user?.email],
    queryFn: async () => {
      const reports = await base44.entities.DailyReport.filter(
        { employee_email: user.email, report_date: moment().format('YYYY-MM-DD') },
        '-created_date',
        1
      );
      return reports[0] || null;
    },
    enabled: !!user?.email,
  });

  const needsDailyReport = !!myDirectoryRecord?.daily_report_required && !todayReport;

  // ── Shift tracking ──
  // The recording interval is read from the workspace record, so the number the
  // admin picks in Settings is the number that actually runs.
  const { lastPointAt } = useLocationTrail({
    enabled: trackLocation && !!activeEntry,
    entryId: activeEntry?.id,
    intervalMs: Number(orgState.settings.tracking_interval_ms) || 0,
  });

  const presenceEnabled = !!myDirectoryRecord?.office_remote
    && !!myDirectoryRecord?.presence_consent
    && !!orgState.settings.presence_checks_enabled;

  const { lastCheck } = usePresenceChecks({
    enabled: presenceEnabled && !!activeEntry,
    entryId: activeEntry?.id,
    intervalMs: Number(orgState.settings.presence_interval_ms) || 0,
    camera: !!myDirectoryRecord?.presence_camera && !!orgState.settings.presence_camera,
    location: !!myDirectoryRecord?.presence_location && !!orgState.settings.presence_location,
    device: !!myDirectoryRecord?.presence_device && !!orgState.settings.presence_device,
  });

  const { data: trailPointCount = 0 } = useQuery({
    queryKey: ['trail-count', activeEntry?.id, lastPointAt],
    queryFn: () => base44.entities.LocationPoint.count({ time_entry_id: activeEntry.id }),
    enabled: !!activeEntry?.id,
  });

  const { data: presenceCheckCount = 0 } = useQuery({
    queryKey: ['presence-count', activeEntry?.id, lastCheck?.id],
    queryFn: () => base44.entities.PresenceCheck.count({ time_entry_id: activeEntry.id }),
    enabled: !!activeEntry?.id,
  });

  const clockInMutation = useMutation({
    mutationFn: async (/** @type {any} */ input) => {
      const { point, jobId, arrival, source } = input;
      const job = jobs.find(j => j.id === jobId);
      if (!job) throw new Error('Select the job you are working on first');
      return runTimeEntryCommand('clock_in', {
        job_id: jobId,
        clock_in_source: arrival ? 'arrival' : 'manual',
        clock_in_location_source: source,
        clock_in_location_label: point?.label,
        location_accuracy: point?.accuracy,
        location_captured_at: point?.capturedAt,
        job_title: job?.title || undefined,
        clock_in_lat: point?.lat ?? location?.lat,
        clock_in_lng: point?.lng ?? location?.lng,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['active-time-entry'] });
      queryClient.invalidateQueries({ queryKey: ['today-entries'] });
      queryClient.invalidateQueries({ queryKey: ['prestart-status'] });
      toast.success('Clocked in successfully');
      // Safety checks the admin wants during the shift open straight away. The
      // clock is already running, so nothing about pay waits on the form.
      if (safetyForms.length > 0) setShowSafetyForms(true);
    },
    onError: (error) => toast.error(error.message || 'Could not clock in. Please try again.'),
  });

  const clockOutMutation = useMutation({
    mutationFn: () =>
      runTimeEntryCommand('clock_out', {
        entry_id: activeEntry.id,
        clock_out_lat: location?.lat,
        clock_out_lng: location?.lng,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['active-time-entry'] });
      queryClient.invalidateQueries({ queryKey: ['today-entries'] });
      toast.success('Clocked out successfully');
    },
  });

  const breakMutation = useMutation({
    mutationFn: () => runTimeEntryCommand('break_toggle', { entry_id: activeEntry.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['active-time-entry'] });
      toast.success(activeEntry?.break_start && !activeEntry?.break_end ? 'Break ended' : 'Break started');
    },
  });

  // Fresh reading at the moment of clock-in, so a stale position cannot pass the site lock
  const refreshPosition = () => new Promise((resolve) => {
    if (!navigator.geolocation) {
      setGpsError('This device cannot share a location.');
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, capturedAt: pos.timestamp };
        setLocation(next);
        setGpsError('');
        resolve(next);
      },
      () => {
        setGpsError('Device location is unavailable. Turn on location services for this app.');
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });

  const beginClockIn = async ({ jobId, arrival, point, source }) => {
    clockInPointRef.current = { point, jobId, arrival, source };
    let status;
    try {
      const response = await base44.functions.invoke('timeEntryCommand', {action: 'prestart_status', job_id: jobId});
      status = response.data;
      queryClient.setQueryData(['prestart-status', user?.email, jobId], status);
    } catch {
      toast.error('Pre-start requirements could not be loaded. Please try again.');
      return;
    }
    if (!status.prestarts?.length) {
      toast.error('Ask your administrator to assign a pre-start form for your position before clocking in.');
      return;
    }
    const blockers = arrival ? (status.before || []).filter(f => f.form_type !== 'prestart') : (status.before || []);
    if (blockers.length > 0) {
      // Employees must be onsite (location captured) to complete the pre-start check.
      if ((gpsRequired || site) && !point) {
        toast.error('You must be onsite to complete the pre-start check. Enable location access and try again.');
        return;
      }
      setClockInForms(blockers);
      setShowPreStartForms(true);
      return;
    }
    clockInMutation.mutate({ point, jobId, arrival, source });
  };

  const handleClockInClick = async (jobOverride) => {
    const jobId = typeof jobOverride === 'string' ? jobOverride : selectedJob;
    if (!jobs.some(job => job.id === jobId)) {
      setJobPickerOpen(true);
      toast.error(jobs.length ? 'Select the job you are working on first' : 'No jobs are available. Ask your admin to create a job before clocking in.');
      return;
    }
    setSelectedJob(jobId);
    const arrival = typeof jobOverride === 'string';
    const fresh = (canUseGps || site || arrival) ? await refreshPosition() : null;
    const point = fresh || location;
    // GPS enforcement: without a device fix the employee enters their location by
    // hand, so no shift ever starts with an empty position.
    if (gpsRequired && !fresh) {
      pendingClockInRef.current = { jobId, arrival };
      setShowManualLocation(true);
      return;
    }
    const metres = point && site ? distanceMetres(point, site) : null;
    if (site && metres === null) {
      toast.error(`Turn on location access so we can confirm you are at ${site.label}`);
      return;
    }
    if (site && metres > site.radius) {
      toast.error(`You are ${Math.round(metres)} m from ${site.label}. Clock in within ${site.radius} m of the site.`);
      return;
    }
    if (arrival) {
      const arrivalSite = jobArrivalSite(jobs.find(job => job.id === jobId));
      if (!point || !arrivalSite || !Number.isFinite(point.capturedAt)
        || Date.now() - point.capturedAt > ARRIVAL_FRESH_MS || !Number.isFinite(point.accuracy)
        || distanceMetres(point, arrivalSite) + point.accuracy > arrivalSite.radius) {
        toast.error('Confirm your location inside this job’s radius before using the arrival prompt.');
        return;
      }
    }
    await beginClockIn({ jobId, arrival, point, source: fresh ? 'gps' : undefined });
  };

  const handleManualLocationConfirm = (manualPoint) => {
    const pending = pendingClockInRef.current;
    pendingClockInRef.current = null;
    setShowManualLocation(false);
    if (!pending) return;
    beginClockIn({ ...pending, point: manualPoint, source: 'manual' });
  };

  // Finish clock-in once every required form has been submitted
  const completePreStartCheck = () => {
    clockInMutation.mutate(clockInPointRef.current);
  };

  // The daily report, when the admin requires one, comes before the clock-out
  const finishClockOut = () => {
    if (needsDailyReport) {
      setShowDailyReport(true);
      return;
    }
    clockOutMutation.mutate();
  };

  // A safety form still due during the shift never stops a worker clocking out,
  // so the time record stays accurate.
  const handleClockOutClick = () => finishClockOut();

  const isOnBreak = activeEntry?.break_start && !activeEntry?.break_end;
  const elapsed = activeEntry ? moment.duration(currentTime.diff(moment(activeEntry.clock_in))) : null;
  const todayTotal = todayEntries.reduce((sum, e) => sum + (e.total_hours || 0), 0);

  return (
    <div className="max-w-lg mx-auto space-y-6">
      {prestartQuery.isError && <p role="alert" className="text-destructive">Pre-start requirements could not be loaded. Retry before starting work.</p>}
      {/* Clock Display */}
      <div className="bg-card rounded-2xl border border-border p-8 text-center">
        <p className="text-sm text-muted-foreground font-medium uppercase tracking-wider">
          {currentTime.format('dddd, D MMMM')}
        </p>
        <p className="text-5xl md:text-6xl font-bold tracking-tight mt-2 font-mono">
          {currentTime.format('HH:mm')}
        </p>
        <p className="text-lg text-muted-foreground font-mono mt-1">{currentTime.format(':ss')}</p>

        {location && (
          <div className="mt-4 flex justify-center">
            <LocationMapLink lat={location.lat} lng={location.lng} label="Current location" />
          </div>
        )}
      </div>

      {/* The workspace GPS rule, shown before the shift starts */}
      {!activeEntry && gpsRequired && (
        <LocationStatusCard
          consentGiven={consentGiven}
          position={location}
          error={gpsError}
          busy={false}
          onEnableTracking={async () => {
            try {
              await saveConsent(true);
            } catch {
              toast.error('Could not turn on location. Please try again.');
              return;
            }
            refreshPosition();
          }}
          onRetry={refreshPosition}
        />
      )}

      {/* Active Session */}
      {activeEntry && (
        <div className="bg-success/5 border border-success/20 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-success animate-pulse" />
            <span className="text-sm font-medium text-success">Currently Clocked In</span>
          </div>
          {activeEntry.job_title && (
            <p className="text-sm text-muted-foreground">Job: {activeEntry.job_title}</p>
          )}
          <p className="text-2xl font-bold font-mono">
            {String(Math.floor(elapsed?.asHours() || 0)).padStart(2, '0')}:
            {String(elapsed?.minutes() || 0).padStart(2, '0')}:
            {String(elapsed?.seconds() || 0).padStart(2, '0')}
          </p>
          {isOnBreak && (
            <p className="text-sm text-amber-600 font-medium">On break</p>
          )}
          <ShiftTrackingStatus
            trailPoints={trailPointCount}
            presenceEnabled={presenceEnabled}
            presenceChecks={presenceCheckCount}
            lastCheckAt={lastCheck?.captured_at}
            lastCheckType={lastCheck?.check_type}
          />
          {/* Clock-in location */}
          {activeEntry.clock_in_lat && (
            <div className="pt-2 border-t border-success/20">
              <LocationMapLink
                lat={activeEntry.clock_in_lat}
                lng={activeEntry.clock_in_lng}
                label={activeEntry.clock_in_location_source === 'manual' ? 'Clocked in at (entered manually)' : 'Clocked in at'}
              />
            </div>
          )}
        </div>
      )}

      {/* Safety check the admin wants during the shift — the clock keeps running */}
      {safetyForms.length > 0 && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-warning flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium">Required pre-start / safety forms due</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {safetyForms.length} form{safetyForms.length > 1 ? 's' : ''} to complete. Complete these now before starting work. Your shift keeps running.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2 h-8 text-xs gap-1.5"
              onClick={() => setShowSafetyForms(true)}
            >
              Complete now
            </Button>
          </div>
        </div>
      )}

      <JobArrivalPrompt jobs={jobs} email={user?.email} active={!!activeEntry || activeEntryLoading}
        busy={clockInMutation.isPending || showPreStartForms} onClockIn={handleClockInClick} />

      {/* Job Selection (when not clocked in) */}
      {!activeEntry && (
        <div className="space-y-2">
          <Label>Select Job *</Label>
          <Select value={selectedJob} onValueChange={setSelectedJob} open={jobPickerOpen} onOpenChange={setJobPickerOpen}>
            <SelectTrigger>
              <SelectValue placeholder="Choose the job you're on..." />
            </SelectTrigger>
            <SelectContent>
              {jobs.map(job => (
                <SelectItem key={job.id} value={job.id} className={isAssignedJob(job) ? 'bg-success/15 text-success font-semibold focus:bg-success/25 focus:text-success' : ''}>
                  {job.job_number} – {job.title}{isAssignedJob(job) ? ' · Assigned to you' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {jobs.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No jobs have been created yet. Ask your admin to create one.
            </p>
          )}
        </div>
      )}

      {/* Work site lock set by an admin */}
      {!activeEntry && site && (
        <div className={`rounded-xl border p-4 flex items-start gap-3 ${outsideSite ? 'border-destructive/30 bg-destructive/5' : 'border-success/20 bg-success/5'}`}>
          {outsideSite
            ? <MapPin className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
            : <CheckCircle2 className="h-5 w-5 text-success flex-shrink-0 mt-0.5" />}
          <div className="text-sm">
            <p className="font-medium">Clock-in site: {site.label}</p>
            <p className="text-muted-foreground mt-0.5">
              {distanceToSite === null
                ? 'Waiting for your location. Turn on location access to clock in.'
                : outsideSite
                  ? `You are ${Math.round(distanceToSite)} m away. Move within ${site.radius} m of the site to clock in.`
                  : `You are ${Math.round(distanceToSite)} m from the site. You can clock in.`}
            </p>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="space-y-3">
        {!activeEntry ? (
          <div className="space-y-2">
            <Button
              onClick={handleClockInClick}
              disabled={clockInMutation.isPending}
              className="w-full h-16 text-lg font-semibold rounded-xl gap-3 bg-success hover:bg-success/90 text-success-foreground"
            >
              <Play className="h-6 w-6" /> Clock In
            </Button>
            {requiredForms.length > 0 && (
              <button
                type="button"
                onClick={handleClockInClick}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-700 hover:bg-amber-100 transition-colors"
              >
                <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                {requiredForms.length} form{requiredForms.length > 1 ? 's' : ''} need completing before clock-in — tap to open
              </button>
            )}
            {!selectedJob && jobs.length > 0 && (
              <p className="text-center text-xs text-muted-foreground">
                Pick the job you're working on to unlock clock-in.
              </p>
            )}
            {requiredForms.length > 0 && (trackLocation || site) && !location && (
              <p className="text-center text-xs text-muted-foreground">
                You must be onsite with location enabled to clock in.
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Button
              onClick={() => breakMutation.mutate()}
              disabled={breakMutation.isPending}
              variant="outline"
              className="h-14 gap-2 rounded-xl"
            >
              <Coffee className="h-5 w-5" />
              {isOnBreak ? 'End Break' : 'Start Break'}
            </Button>
            <Button
              onClick={handleClockOutClick}
              disabled={clockOutMutation.isPending}
              className="h-14 gap-2 rounded-xl bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              <LogOut className="h-5 w-5" /> Clock Out
            </Button>
          </div>
        )}
        {activeEntry && needsDailyReport && (
          <p className="text-center text-xs text-muted-foreground">
            A daily report of today's work is required before you clock out.
          </p>
        )}
      </div>

      {/* Today's Summary */}
      <div className="bg-card rounded-xl border border-border p-5">
        <h3 className="font-semibold text-sm mb-3">Today's Summary</h3>
        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <p className="text-xs text-muted-foreground">Total Hours</p>
            <p className="text-lg font-bold">{todayTotal.toFixed(1)}h</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Entries</p>
            <p className="text-lg font-bold">{todayEntries.length}</p>
          </div>
        </div>
        {todayEntries.length > 0 && (
          <div className="space-y-4">
            {todayEntries.map(e => (
              <div key={e.id} className="border-t border-border pt-3 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    {moment(e.clock_in).format('h:mm A')} – {e.clock_out ? moment(e.clock_out).format('h:mm A') : 'Active'}
                  </span>
                  <span className="font-medium">{e.total_hours ? `${e.total_hours}h` : '—'}</span>
                </div>
                {/* Clock-in map link */}
                {e.clock_in_lat && (
                  <LocationMapLink
                    lat={e.clock_in_lat}
                    lng={e.clock_in_lng}
                    label={e.clock_in_location_source === 'manual'
                      ? `Clock in (entered manually${e.clock_in_location_label ? `: ${e.clock_in_location_label}` : ''})`
                      : 'Clock in'}
                  />
                )}
                {/* Clock-out map link */}
                {e.clock_out_lat && (
                  <LocationMapLink lat={e.clock_out_lat} lng={e.clock_out_lng} label="Clock out" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {isAdmin && <AdminClockPanel />}

      <ManualLocationDialog
        open={showManualLocation}
        onOpenChange={setShowManualLocation}
        onConfirm={handleManualLocationConfirm}
      />

      {showPreStartForms && clockInForms.length > 0 && (
        <PreStartFormModal
          forms={clockInForms}
          assignments={myAssignments}
          jobId={selectedJob || undefined}
          open={showPreStartForms}
          onOpenChange={setShowPreStartForms}
          onAllCompleted={completePreStartCheck}
        />
      )}

      {showSafetyForms && safetyForms.length > 0 && (
        <PreStartFormModal
          forms={safetyForms}
          assignments={myAssignments}
          jobId={activeEntry?.job_id || selectedJob || undefined}
          open={showSafetyForms}
          onOpenChange={setShowSafetyForms}
          onAllCompleted={() => {
            setShowSafetyForms(false);
            queryClient.invalidateQueries({ queryKey: ['clockin-assignments'] });
            queryClient.invalidateQueries({ queryKey: ['prestart-status'] });
          }}
          eyebrow="Required after arrival clock-in"
          submitLabel="Submit"
          doneMessage="Required checks completed."
        />
      )}

      {showDailyReport && (
        <DailyReportModal
          open={showDailyReport}
          onOpenChange={setShowDailyReport}
          employee={{ email: user.email, full_name: user.full_name }}
          organizationId={user.organization_id}
          filedBy={user.email}
          note="Required before you clock out — list each job and the work completed."
          defaultJob={activeEntry?.job_id ? { id: activeEntry.job_id, title: activeEntry.job_title } : null}
          onSubmitted={() => {
            setShowDailyReport(false);
            clockOutMutation.mutate();
          }}
        />
      )}
    </div>
  );
}