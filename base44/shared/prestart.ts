import { nzSafetyForm } from './nzSafety.ts';
import { readAll } from './pagination.ts';
import { formTiming } from './formTiming.ts';
import { distanceMetres } from './geofence.ts';
export function workDay(value: any, timezone = 'Pacific/Auckland') {
 const date = new Date(value);
 if (!Number.isFinite(date.getTime())) return '';
 try { return new Intl.DateTimeFormat('en-CA', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(date); }
 catch { return new Intl.DateTimeFormat('en-CA', {timeZone: 'Pacific/Auckland', year:'numeric', month:'2-digit', day:'2-digit'}).format(date); }
}
export function previousDay(now: Date, timezone: string) {
 const today = workDay(now, timezone);
 return new Date(new Date(today + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0,10);
}
export async function prestartRequirements(svc: any, org: any, email: string, job: any, now = new Date()) {
 const normalizedEmail = String(email || '').trim().toLowerCase();
 const assignments = await readAll(svc.entities.FormAssignment, {organization_id: org.id});
 const templates = (await readAll(svc.entities.FormTemplate, {organization_id: org.id})).map(nzSafetyForm);
 // A person assignment follows that employee. A job assignment is a persistent
 // daily rule for every employee assigned to the selected job.
 const assignedToJob = (job?.assigned_workers || []).some(
  (worker: any) => String(worker).trim().toLowerCase() === normalizedEmail);
 const applicableAssignments = assignments.filter((assignment: any) => {
  const jobScope = assignment.assignment_scope === 'job' || !String(assignment.employee_email || '').trim();
  if (jobScope) return assignedToJob && !!job?.id && assignment.job_id === job.id;
  if (String(assignment.employee_email || '').trim().toLowerCase() !== normalizedEmail) return false;
  return assignment.job_id ? assignment.job_id === job?.id : assignedToJob;
 });
 const assigned = new Set(applicableAssignments.map((a: any) => a.form_template_id));
 const prestarts = templates.filter((f: any) =>
  f.is_active !== false && f.form_type === 'prestart' && assigned.has(f.id));
 const timezone = org.timezone || 'Pacific/Auckland';
 const today = workDay(now, timezone);
 const submissions = job ? await readAll(svc.entities.FormSubmission, {organization_id: org.id, employee_email: email, job_id: job.id}) : [];
 const completed = new Set(submissions.filter((s: any) => workDay(s.submitted_at, timezone) === today && s.safe_to_start === true).map((s: any) => s.form_template_id));
 const pending = applicableAssignments.filter((a: any) => ['pending','overdue'].includes(a.status));
 const other = templates.filter((f: any) => f.is_active !== false && f.form_type !== 'prestart' && f.form_type !== 'induction' && pending.some((a: any) => a.form_template_id === f.id));
 return {prestarts, before: [...prestarts.filter((f: any) => !completed.has(f.id)), ...other.filter((f: any) => formTiming(f) === 'before_clockin')],
 after: other.filter((f: any) => formTiming(f) === 'after_clockin'), assignments: pending};
}
export function validArrival(job: any, body: any, email: string, now = Date.now()) {
 const values = [job?.arrival_lat, job?.arrival_lng, body.clock_in_lat, body.clock_in_lng, body.location_accuracy, body.location_captured_at];
 if (values.some(v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)))) return false;
 const radius = Number(job.arrival_radius_m || 150), accuracy = Number(body.location_accuracy), captured = Number(body.location_captured_at);
 return job.arrival_prompt_enabled === true && !['completed','cancelled','invoiced'].includes(job.status)
 && (job.assigned_workers || []).some((e: any) => String(e).toLowerCase() === email)
 && radius >= 25 && radius <= 5000 && accuracy >= 0 && captured <= now && now - captured <= 30000
 && Math.abs(Number(body.clock_in_lat)) <= 90 && Math.abs(Number(body.clock_in_lng)) <= 180
 && distanceMetres(Number(body.clock_in_lat), Number(body.clock_in_lng), Number(job.arrival_lat), Number(job.arrival_lng)) + accuracy <= radius;
}
