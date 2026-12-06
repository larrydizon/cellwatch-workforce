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
      const [staff, jobStatus, openShifts, pendingLeave, formCount, companySources] = await Promise.all([
        svc.entities.Employee.filter({ organization_id: organizationId }, 'full_name', 200).catch(() => []),
        svc.entities.Job.aggregate({ query: { organization_id: organizationId }, groupBy: 'status' }).catch(() => ({ rows: [] })),
        svc.entities.TimeEntry.count({ organization_id: organizationId, status: 'active' }).catch(() => 0),
        svc.entities.LeaveRequest.count({ organization_id: organizationId, status: 'pending' }).catch(() => 0),
        svc.entities.FormTemplate.count({ organization_id: organizationId }).catch(() => 0),
        svc.entities.KnowledgeSource.filter({ organization_id: organizationId }, '-created_date', 20).catch(() => []),
      ]);
      sources = listItems(companySources);
      const people = listItems(staff);
      const active = people.filter((person: any) => person.is_active !== false);
      const jobLines = (jobStatus?.rows || [])
        .map((row: any) => `${row.status || 'unknown'}: ${Number(row.count) || 0}`)
        .join(', ') || 'no jobs recorded';
      snapshot = [
        `Access scope: company administrator — company-wide records`,
        `Company: ${describe(organization?.name)}`,
        `Industry: ${describe(organization?.industry)}`,
        `Plan: ${describe(organization?.plan)} (${describe(organization?.plan_status)})`,
        `People: ${people.length} on the books, ${active.length} active`,
        `Roles: ${['admin', 'operations_manager', 'supervisor', 'user'].map((role) => `${role} ${people.filter((p: any) => (p.role || 'user') === role).length}`).join(', ')}`,
        `Jobs by status: ${jobLines}`,
        `Shifts currently open: ${openShifts}`,
        `Pending leave requests: ${pendingLeave}`,
        `Form templates: ${formCount}`,
      ].join('\n');
    } else {
      const email = normalizeEmail(user.email);
      const [employeeRows, allJobs, shifts, entries, leave, assignments, locations, companySources] = await Promise.all([
        svc.entities.Employee.filter({ organization_id: organizationId, email }, '-created_date', 5).catch(() => []),
        svc.entities.Job.filter({ organization_id: organizationId }, '-created_date', 200).catch(() => []),
        svc.entities.Shift.filter({ organization_id: organizationId, employee_email: email }, '-start_time', 100).catch(() => []),
        svc.entities.TimeEntry.filter({ organization_id: organizationId, employee_email: email }, '-clock_in', 100).catch(() => []),
        svc.entities.LeaveRequest.filter({ organization_id: organizationId, employee_email: email }, '-created_date', 50).catch(() => []),
        svc.entities.FormAssignment.filter({ organization_id: organizationId, employee_email: email }, '-assigned_at', 100).catch(() => []),
        svc.entities.LocationPoint.filter({ organization_id: organizationId, employee_email: email }, '-recorded_at', 5).catch(() => []),
        svc.entities.KnowledgeSource.filter({ organization_id: organizationId }, '-created_date', 20).catch(() => []),
      ]);
      sources = listItems(companySources);
      const employee = listItems(employeeRows)[0] || {};
      const ownEntries = listItems(entries);
      const ownShifts = listItems(shifts);
      const ownLeave = listItems(leave);
      const ownAssignments = listItems(assignments);
      const assignedJobs = listItems(allJobs).filter((job: any) => {
        const assigned = Array.isArray(job.assigned_employees) ? job.assigned_employees.map(normalizeEmail) : [];
        return assigned.includes(email) || normalizeEmail(job.employee_email) === email || normalizeEmail(job.assigned_to) === email;
      });
      const latestLocation = listItems(locations)[0];
      const approvedHours = ownEntries
        .filter((entry: any) => entry.status === 'approved')
        .reduce((sum: number, entry: any) => sum + Number(entry.total_hours || 0), 0);
      snapshot = [
        `Access scope: employee — only records belonging to ${email}. Never discuss another employee's records.`,
        `Company: ${describe(organization?.name)}`,
        `Employee: ${describe(employee.full_name || user.full_name)}`,
        `Position: ${describe(employee.position || employee.job_title || user.position)}`,
        `Assigned jobs: ${assignedJobs.map((job: any) => job.title || job.name).filter(Boolean).join(', ') || 'none recorded'}`,
        `Scheduled shifts: ${ownShifts.length}`,
        `Time entries: ${ownEntries.length}; approved hours in loaded history: ${approvedHours.toFixed(2)}`,
        `Active clock-in: ${ownEntries.some((entry: any) => entry.status === 'active') ? 'yes' : 'no'}`,
        `Leave requests: ${ownLeave.length}; pending: ${ownLeave.filter((item: any) => item.status === 'pending').length}`,
        `Forms assigned: ${ownAssignments.length}; pending: ${ownAssignments.filter((item: any) => ['pending', 'overdue'].includes(item.status)).length}`,
        `Latest recorded location: ${latestLocation ? `${describe(latestLocation.lat ?? latestLocation.latitude)}, ${describe(latestLocation.lng ?? latestLocation.longitude)} at ${describe(latestLocation.recorded_at || latestLocation.created_date)}` : 'none recorded'}`,
      ].join('\n');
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