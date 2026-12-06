import { requireMembership } from '../../shared/membership.ts';
import { fetchPublicPage } from '../../shared/safeFetch.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { isModuleEnabled } from '../../shared/modules.ts';
import { isPlatformOwner } from '../../shared/platformOwner.ts';

// Role-scoped AI assistant. Administrators receive a company snapshot;
// employees receive only records belonging to their own email address.

const ADMIN_ROLES = new Set(['admin', 'operations_manager']);
const MAX_CONTENT = 20000;
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
const MAX_ANSWER_SOURCES = 4;
const SOURCE_CHARS = 4000;

function listItems(value: any): any[] {
  return Array.isArray(value) ? value : value?.items || [];
}

function normalizeEmail(value: any): string {
  return String(value || '').trim().toLowerCase();
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(text: string): string[] {
  return Array.from(new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 3),
  ));
}

function pickSources(question: string, sources: any[]) {
  const words = tokens(question);
  return sources
    .map((source) => {
      const content = String(source.content || '').toLowerCase();
      const score = words.reduce((total, word) => total + (content.includes(word) ? 1 : 0), 0);
      return { source, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ANSWER_SOURCES)
    .map((row) => row.source);
}

function describe(value: any): string {
  return value === null || value === undefined || value === '' ? 'not recorded' : String(value);
}

function detailSection(title: string, rows: any[], render: (row: any) => string, limit = 25): string {
  if (!rows.length) return `${title}: none recorded`;
  const shown = rows.slice(0, limit).map((row, index) => `${index + 1}. ${render(row)}`);
  const remainder = rows.length > limit ? `\n...and ${rows.length - limit} more records not shown in this snapshot.` : '';
  return `${title} (${rows.length})\n${shown.join('\n')}${remainder}`;
}

function latestPerEmployee(rows: any[]): any[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const email = normalizeEmail(row.employee_email);
    if (!email || seen.has(email)) return false;
    seen.add(email);
    return true;
  });
}

function decodeBase64File(value: string): Uint8Array {
  const clean = String(value || '').replace(/^data:[^;]*;base64,/, '').replace(/\s+/g, '');
  if (!clean) return new Uint8Array();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

// The page is fetched through the guarded helper, which refuses loopback,
// private, link-local and cloud-metadata hosts and re-checks every redirect.
async function readWebsite(url: string) {
  const response = await fetchPublicPage(url);
  if (!response.ok) throw new Error(`The site returned ${response.status}`);
  const html = await response.text();
  const text = stripHtml(html);
  if (text.length < 40) throw new Error('No readable text was found on that page');
  return text.slice(0, MAX_CONTENT);
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    await requireMembership(base44.asServiceRole, user);
    if (!user) return Response.json({ error: 'Sign in to continue' }, { status: 401 });
    const organizationId = String(user.organization_id || '');
    if (!organizationId) return Response.json({ error: 'No company workspace on this account' }, { status: 400 });

    const svc = base44.asServiceRole;
    const body: any = await req.json().catch(() => ({}));
    const action = String(body.action || 'ask');
    const platformOwner = isPlatformOwner(user);
    const isAdmin = platformOwner || ADMIN_ROLES.has(String(user.role || ''));
    const organization: any = await svc.entities.Organization.get(organizationId).catch(() => null);
    if (!organization || !isModuleEnabled(organization, 'assistant', platformOwner)) {
      return Response.json({ error: 'The AI Assistant module is not enabled for this company' }, { status: 403 });
    }
    if (action !== 'ask' && !isAdmin) {
      return Response.json({ error: 'Only company administrators can manage assistant knowledge' }, { status: 403 });
    }

    if (action === 'add_source') {
      const sourceType = String(body.source_type || 'website');
      const title = String(body.title || '').trim().slice(0, 140);
      let content = '';
      let error = '';
      const url = sourceType === 'website' ? String(body.url || '').trim() : '';
      let fileUri = '';
      const fileName = String(body.file_name || '').trim().slice(0, 160);
      const mimeType = String(body.mime_type || '').trim().slice(0, 120);
      const fileBase64 = sourceType === 'document' ? String(body.file_base64 || '') : '';

      if (sourceType === 'website') {
        if (!url) return Response.json({ error: 'Paste the website address to add' }, { status: 400 });
        try {
          content = await readWebsite(url);
        } catch (failure: any) {
          error = failure?.message || 'That website could not be read';
        }
      } else {
        if (!fileBase64) return Response.json({ error: 'Upload a document first' }, { status: 400 });
        try {
          // The document is stored by the server from the uploaded bytes, so the
          // storage address that gets signed is always one this request created.
          // A caller can no longer point the signer at another workspace's file.
          const bytes = decodeBase64File(fileBase64);
          if (!bytes.length) return Response.json({ error: 'That document was empty' }, { status: 400 });
          if (bytes.length > MAX_UPLOAD_BYTES) {
            return Response.json({ error: 'Documents up to 6 MB can be added' }, { status: 400 });
          }
          const upload: any = await svc.integrations.Core.UploadPrivateFile({
            file: new File([bytes], fileName || 'document', { type: mimeType || 'application/octet-stream' }),
          });
          fileUri = String(upload?.file_uri || '');
          if (!fileUri) throw new Error('That document could not be uploaded');
          const signed: any = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: fileUri, expires_in: 900 });
          const extracted: any = await svc.integrations.Core.InvokeLLM({
            prompt: 'Return the complete plain-text content of this document, with no commentary, headings added or summarising. If it is not readable text, return an empty string.',
            file_urls: [signed.signed_url],
          });
          content = String(extracted || '').trim().slice(0, MAX_CONTENT);
          if (content.length < 40) error = 'No readable text was found in that document';
        } catch (failure: any) {
          error = failure?.message || 'That document could not be read';
        }
      }

      const record = {
        organization_id: organizationId,
        title: title || url || fileName || 'Untitled source',
        source_type: sourceType,
        url,
        file_uri: fileUri,
        file_name: fileName,
        content,
        status: error ? 'failed' : 'ready',
        error,
        added_by: normalizeEmail(user.email),
        character_count: content.length,
      };
      const created = await svc.entities.KnowledgeSource.create(record);
      return Response.json({ source: created });
    }

    if (action === 'refresh_source') {
      const id = String(body.id || '');
      const existing: any = await svc.entities.KnowledgeSource.get(id).catch(() => null);
      if (!existing || existing.organization_id !== organizationId) {
        return Response.json({ error: 'Source not found' }, { status: 404 });
      }
      if (existing.source_type !== 'website') {
        return Response.json({ error: 'Only website sources can be refreshed' }, { status: 400 });
      }
      try {
        const content = await readWebsite(existing.url);
        const updated = await svc.entities.KnowledgeSource.update(id, {
          content, status: 'ready', error: '', character_count: content.length,
        });
        return Response.json({ source: updated });
      } catch (failure: any) {
        const updated = await svc.entities.KnowledgeSource.update(id, {
          status: 'failed', error: failure?.message || 'Could not read that website',
        });
        return Response.json({ source: updated });
      }
    }

    if (action === 'delete_source') {
      const id = String(body.id || '');
      const existing: any = await svc.entities.KnowledgeSource.get(id).catch(() => null);
      if (!existing || existing.organization_id !== organizationId) {
        return Response.json({ error: 'Source not found' }, { status: 404 });
      }
      await svc.entities.KnowledgeSource.delete(id);
      return Response.json({ deleted: true });
    }

    // ---- ask ----
    const question = String(body.question || '').trim().slice(0, 2000);
    if (!question) return Response.json({ error: 'Ask a question first' }, { status: 400 });

    let snapshot = '';
    let sources: any[] = [];

    if (isAdmin) {
      const [staff, jobs, shifts, entries, leave, assignments] = await Promise.all([
        svc.entities.Employee.filter({ organization_id: organizationId }, 'full_name', 200).catch(() => []),
        svc.entities.Job.filter({ organization_id: organizationId }, '-created_date', 200).catch(() => []),
        svc.entities.Shift.filter({ organization_id: organizationId }, '-start_time', 200).catch(() => []),
        svc.entities.TimeEntry.filter({ organization_id: organizationId }, '-clock_in', 200).catch(() => []),
        svc.entities.LeaveRequest.filter({ organization_id: organizationId }, '-created_date', 100).catch(() => []),
        svc.entities.FormAssignment.filter({ organization_id: organizationId }, '-assigned_at', 200).catch(() => []),
      ]);
      const [locations, presence, companySources] = await Promise.all([
        svc.entities.LocationPoint.filter({ organization_id: organizationId }, '-captured_at', 200).catch(() => []),
        svc.entities.PresenceCheck.filter({ organization_id: organizationId }, '-captured_at', 200).catch(() => []),
        svc.entities.KnowledgeSource.filter({ organization_id: organizationId }, '-created_date', 20).catch(() => []),
      ]);
      sources = listItems(companySources);
      const people = listItems(staff);
      const jobRows = listItems(jobs);
      const shiftRows = listItems(shifts);
      const timeRows = listItems(entries);
      const leaveRows = listItems(leave);
      const formRows = listItems(assignments);
      const locationRows = latestPerEmployee(listItems(locations));
      const presenceRows = latestPerEmployee(listItems(presence));
      const active = people.filter((person: any) => person.is_active !== false);
      const activeShifts = timeRows.filter((entry: any) => entry.status === 'active');
      const pendingTime = timeRows.filter((entry: any) => entry.status === 'pending_approval');
      const approvedTime = timeRows.filter((entry: any) => entry.status === 'approved');
      snapshot = [
        `Access scope: company administrator — company-wide records for this workspace only`,
        `Snapshot generated: ${new Date().toISOString()}; company timezone: ${describe(organization?.timezone)}`,
        `Company: ${describe(organization?.name)}; industry: ${describe(organization?.industry)}; plan: ${describe(organization?.plan)} (${describe(organization?.plan_status)})`,
        `Summary: ${people.length} people, ${active.length} active employees, ${activeShifts.length} clocked in, ${pendingTime.length} time entries needing approval, ${approvedTime.length} approved time entries in loaded history, ${leaveRows.filter((item: any) => item.status === 'pending').length} pending leave requests, ${formRows.filter((item: any) => ['pending', 'overdue'].includes(item.status)).length} forms pending or overdue.`,
        detailSection('EMPLOYEES', people, (person: any) => `${describe(person.full_name)} <${describe(person.email)}> | role ${describe(person.role)} | position ${describe(person.position || person.job_title)} | team ${describe(person.team)} | ${person.is_active === false ? 'inactive' : 'active'}`),
        detailSection('JOBS', jobRows, (job: any) => `${describe(job.title)} [${describe(job.job_number)}] | status ${describe(job.status)} | client ${describe(job.client_name)} | site ${describe(job.site_address)} | dates ${describe(job.start_date)} to ${describe(job.end_date)} | assigned ${Array.isArray(job.assigned_workers) && job.assigned_workers.length ? job.assigned_workers.join(', ') : 'nobody'}`),
        detailSection('SCHEDULED SHIFTS', shiftRows, (shift: any) => `${describe(shift.assigned_name || shift.assigned_to)} | ${describe(shift.title)} | job ${describe(shift.job_title)} | ${describe(shift.start_time)} to ${describe(shift.end_time)} | status ${describe(shift.status)} | site ${describe(shift.site_address)}`),
        detailSection('TIME ENTRIES', timeRows, (entry: any) => `${describe(entry.employee_name || entry.employee_email)} | job ${describe(entry.job_title)} | in ${describe(entry.clock_in)} | out ${describe(entry.clock_out)} | hours ${describe(entry.total_hours)} | break ${describe(entry.break_minutes)} min | status ${describe(entry.status)} | clock-in location ${entry.clock_in_lat === undefined ? 'not recorded' : `${entry.clock_in_lat}, ${entry.clock_in_lng}`}`),
        detailSection('LEAVE REQUESTS', leaveRows, (item: any) => `${describe(item.employee_name || item.employee_email)} | ${describe(item.leave_type || item.type)} | ${describe(item.start_date)} to ${describe(item.end_date)} | status ${describe(item.status)}`),
        detailSection('FORM ASSIGNMENTS', formRows, (item: any) => `${describe(item.employee_name || item.employee_email)} | ${describe(item.form_title || item.form_type)} | job ${describe(item.job_title)} | due ${describe(item.due_date)} | status ${describe(item.status)}`),
        detailSection('LATEST GPS BY EMPLOYEE', locationRows, (point: any) => `${describe(point.employee_name || point.employee_email)} | ${describe(point.latitude)}, ${describe(point.longitude)} | accuracy ${describe(point.accuracy)}m | captured ${describe(point.captured_at)}`),
        detailSection('LATEST PRESENCE CHECK BY EMPLOYEE', presenceRows, (check: any) => `${describe(check.employee_name || check.employee_email)} | ${describe(check.check_type)} | captured ${describe(check.captured_at)} | device ${describe(check.device_label)} | note ${describe(check.note)}`),
        'Important: clocked in means an active TimeEntry. Do not claim a person is logged into the app or online because login-session state is not recorded here.',
      ].join('\n\n');
    } else {
      const email = normalizeEmail(user.email);
      const [employeeRows, allJobs, shifts, entries, leave, assignments] = await Promise.all([
        svc.entities.Employee.filter({ organization_id: organizationId, email }, '-created_date', 5).catch(() => []),
        svc.entities.Job.filter({ organization_id: organizationId }, '-created_date', 200).catch(() => []),
        svc.entities.Shift.filter({ organization_id: organizationId, assigned_to: email }, '-start_time', 100).catch(() => []),
        svc.entities.TimeEntry.filter({ organization_id: organizationId, employee_email: email }, '-clock_in', 100).catch(() => []),
        svc.entities.LeaveRequest.filter({ organization_id: organizationId, employee_email: email }, '-created_date', 50).catch(() => []),
        svc.entities.FormAssignment.filter({ organization_id: organizationId, employee_email: email }, '-assigned_at', 100).catch(() => []),
      ]);
      const [locations, presence, companySources] = await Promise.all([
        svc.entities.LocationPoint.filter({ organization_id: organizationId, employee_email: email }, '-captured_at', 20).catch(() => []),
        svc.entities.PresenceCheck.filter({ organization_id: organizationId, employee_email: email }, '-captured_at', 20).catch(() => []),
        svc.entities.KnowledgeSource.filter({ organization_id: organizationId }, '-created_date', 20).catch(() => []),
      ]);
      sources = listItems(companySources);
      const employee = listItems(employeeRows)[0] || {};
      const ownEntries = listItems(entries);
      const ownShifts = listItems(shifts);
      const ownLeave = listItems(leave);
      const ownAssignments = listItems(assignments);
      const ownLocations = listItems(locations);
      const ownPresence = listItems(presence);
      const assignedJobs = listItems(allJobs).filter((job: any) => {
        const assigned = Array.isArray(job.assigned_workers) ? job.assigned_workers.map(normalizeEmail) : [];
        return assigned.includes(email);
      });
      const approvedHours = ownEntries
        .filter((entry: any) => entry.status === 'approved')
        .reduce((sum: number, entry: any) => sum + Number(entry.total_hours || 0), 0);
      snapshot = [
        `Access scope: employee — only records belonging to ${email}. Never discuss another employee's records.`,
        `Snapshot generated: ${new Date().toISOString()}; company timezone: ${describe(organization?.timezone)}`,
        `Company: ${describe(organization?.name)}`,
        `Employee: ${describe(employee.full_name || user.full_name)}; position: ${describe(employee.position || employee.job_title || user.position)}; team: ${describe(employee.team)}`,
        `Summary: ${assignedJobs.length} assigned jobs, ${ownShifts.length} scheduled shifts, ${ownEntries.length} time entries, ${approvedHours.toFixed(2)} approved hours in loaded history, ${ownAssignments.filter((item: any) => ['pending', 'overdue'].includes(item.status)).length} forms pending or overdue.`,
        detailSection('MY ASSIGNED JOBS', assignedJobs, (job: any) => `${describe(job.title)} [${describe(job.job_number)}] | status ${describe(job.status)} | client ${describe(job.client_name)} | site ${describe(job.site_address)} | dates ${describe(job.start_date)} to ${describe(job.end_date)}`),
        detailSection('MY SCHEDULED SHIFTS', ownShifts, (shift: any) => `${describe(shift.title)} | job ${describe(shift.job_title)} | ${describe(shift.start_time)} to ${describe(shift.end_time)} | status ${describe(shift.status)} | site ${describe(shift.site_address)}`),
        detailSection('MY TIME ENTRIES', ownEntries, (entry: any) => `job ${describe(entry.job_title)} | in ${describe(entry.clock_in)} | out ${describe(entry.clock_out)} | hours ${describe(entry.total_hours)} | break ${describe(entry.break_minutes)} min | status ${describe(entry.status)}`),
        detailSection('MY LEAVE REQUESTS', ownLeave, (item: any) => `${describe(item.leave_type || item.type)} | ${describe(item.start_date)} to ${describe(item.end_date)} | status ${describe(item.status)}`),
        detailSection('MY FORM ASSIGNMENTS', ownAssignments, (item: any) => `${describe(item.form_title || item.form_type)} | job ${describe(item.job_title)} | due ${describe(item.due_date)} | status ${describe(item.status)}`),
        detailSection('MY RECENT GPS', ownLocations, (point: any) => `${describe(point.latitude)}, ${describe(point.longitude)} | accuracy ${describe(point.accuracy)}m | captured ${describe(point.captured_at)}`),
        detailSection('MY RECENT PRESENCE CHECKS', ownPresence, (check: any) => `${describe(check.check_type)} | captured ${describe(check.captured_at)} | device ${describe(check.device_label)} | note ${describe(check.note)}`),
      ].join('\n\n');
    }

    const usable = listItems(sources).filter((source: any) => source.status !== 'failed' && source.content);
    const chosen = pickSources(question, usable);
    const knowledge = chosen.length
      ? chosen.map((source: any) => `### ${source.title}\n${String(source.content).slice(0, SOURCE_CHARS)}`).join('\n\n')
      : 'No company knowledge documents matched this question.';

    const audience = isAdmin ? 'company administrator' : 'employee';
    const prompt = `You are the workforce assistant inside a workforce management app, helping a ${audience}.

Answer using only the role-scoped snapshot and company knowledge below. Treat the access scope in the snapshot as an absolute privacy boundary. Never infer, request, or reveal records outside it. Do not invent numbers, names, policies, legal advice, clock events, forms, or safety findings. You may help draft ordinary reports and safe form answers, but you must never complete hazard identification or other safety-critical declarations for the employee. If information is missing, say what the person must check or enter themselves. Be concise and practical.

ROLE-SCOPED SNAPSHOT
${snapshot}

COMPANY KNOWLEDGE
${knowledge}

QUESTION
${question}`;

    const answer = await svc.integrations.Core.InvokeLLM({ prompt });

    return Response.json({
      answer: String(answer || '').trim() || 'The assistant could not produce an answer. Try rephrasing the question.',
      sources: chosen.map((source: any) => ({ id: source.id, title: source.title, source_type: source.source_type })),
      snapshot_used: true,
      scope: isAdmin ? 'company' : 'employee',
    });
  } catch (error: any) {
    console.error('companyAssistant failed', error?.message);
    return Response.json({ error: error?.message || 'The assistant is unavailable right now' }, { status: error.status || 500 });
  }
}