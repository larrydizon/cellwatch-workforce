import { nzSafetyForm } from '../../shared/nzSafety.ts';
import { prestartRequirements, workDay, previousDay } from '../../shared/prestart.ts';
import { readAll } from '../../shared/pagination.ts';
import { requireMembership } from '../../shared/membership.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';

function fail(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

function listItems(value: any): any[] {
  return Array.isArray(value) ? value : value?.items || [];
}

function answerIsEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' ||
    (Array.isArray(value) && value.length === 0);
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user: any = await base44.auth.me().catch(() => null);
    await requireMembership(base44.asServiceRole, user);
    if (!user?.email || !user?.organization_id) return fail('Authentication required', 401);

    const body: any = await req.json().catch(() => ({}));
    if (!body.form_template_id) return fail('Form template is required');

    const svc = base44.asServiceRole;
    const form: any = nzSafetyForm(await svc.entities.FormTemplate.get(body.form_template_id));
    if (!form || form.organization_id !== user.organization_id || form.is_active === false) {
      return fail('Form not found', 404);
    }

    const organization = await svc.entities.Organization.get(user.organization_id);
    let job: any = null;
    if (body.job_id) {
      job = await svc.entities.Job.get(body.job_id);
      if (!job || job.organization_id !== user.organization_id) return fail('Job not found', 404);
    }

    const compatible = (source: any) => {
      const reusable = (form.questions || []).filter((question: any) =>
        !question.fresh && !['signature', 'date'].includes(question.type));
      const stored = source.question_snapshot || (source.answers || []).map((answer: any) => ({
        id: answer.question_id,
        label: answer.question_label,
      }));
      return reusable.every((question: any) => stored.some((item: any) =>
        String(item.id || item.question_id) === String(question.id) &&
        String(item.label || item.question_label) === String(question.label)));
    };
    if (body.action === 'saved_answers') {
      const previous = await readAll(svc.entities.FormSubmission, {
        organization_id: user.organization_id, employee_email: user.email.toLowerCase(),
        form_template_id: form.id, ...(job ? {job_id: job.id} : {}),
      }, '-submitted_at');
      const yesterday = previousDay(new Date(), organization.timezone || 'Pacific/Auckland');
      const source = previous.find((r: any) => (job ? r.job_id === job.id : !r.job_id) && compatible(r) && (form.form_type !== 'prestart' ||
        (!!job && r.job_id === job.id && workDay(r.submitted_at, organization.timezone || 'Pacific/Auckland') === yesterday)));
      return Response.json({saved: source ? {id: source.id, submitted_at: source.submitted_at,
        answers: (source.answers || []).filter((a: any) => !(form.questions || []).some((q: any) => q.id === a.question_id && (q.fresh || ['signature','date'].includes(q.type))))} : null});
    }
    let reused: any = null;
    if (body.reused_from_submission_id) {
      reused = await svc.entities.FormSubmission.get(body.reused_from_submission_id);
      if (!reused || reused.organization_id !== user.organization_id || reused.employee_email?.toLowerCase() !== user.email.toLowerCase() ||
        reused.form_template_id !== form.id || (reused.job_id || '') !== (job?.id || '') || !compatible(reused)) return fail('Saved answers do not match this employee, job and current form', 403);
      if (form.form_type === 'prestart' && (body.no_new_hazards !== true ||
        workDay(reused.submitted_at, organization.timezone || 'Pacific/Auckland') !== previousDay(new Date(), organization.timezone || 'Pacific/Auckland'))) {
        return fail('Confirm there are no new hazards to reuse yesterday’s pre-start answers');
      }
    }

    const suppliedAnswers = Array.isArray(body.answers) ? body.answers : [];
    const suppliedById = new Map(
      suppliedAnswers.map((answer: any) => [String(answer?.question_id || ''), answer?.answer]),
    );
    const questions = Array.isArray(form.questions) ? form.questions : [];
    for (const question of questions) {
      const value = suppliedById.get(String(question.id));
      if (question?.required && (answerIsEmpty(value) || (question.type === 'signature' && !String(value).trim()))) {
        return fail(`Required question is unanswered: ${question.label || question.id}`);
      }
    }

    const answers = questions.map((question: any) => ({
      question_id: String(question.id || ''),
      question_label: String(question.label || ''),
      answer: suppliedById.get(String(question.id)) ?? '',
    }));
    if (JSON.stringify(answers).length > 100_000) return fail('Form response is too large', 413);

    let assignment: any = null;
    if (body.assignment_id) {
      assignment = await svc.entities.FormAssignment.get(body.assignment_id);
      if (!assignment || assignment.organization_id !== user.organization_id) {
        return fail('Assignment not found', 404);
      }
      const jobScope = assignment.assignment_scope === 'job' || !String(assignment.employee_email || '').trim();
      const assignedToJob = (job?.assigned_workers || []).some((email: any) =>
        String(email).trim().toLowerCase() === user.email.toLowerCase());
      if (assignment.form_template_id !== form.id ||
          (jobScope && (!job || assignment.job_id !== job.id || !assignedToJob)) ||
          (!jobScope && assignment.employee_email?.toLowerCase() !== user.email.toLowerCase())) {
        return fail('Assignment does not belong to this employee, job and form', 403);
      }
      if (assignment.job_id && assignment.job_id !== job?.id) {
        return fail('This form is assigned to different work', 403);
      }
      if (assignment.status !== 'pending' && assignment.status !== 'overdue') {
        return fail('Assignment is already completed', 409);
      }
    }

    const employeeRecords = listItems(await svc.entities.Employee.filter({
      organization_id: user.organization_id,
      email: user.email.toLowerCase(),
    }, { limit: 1 }));
    const employeeName = employeeRecords[0]?.full_name || user.full_name || user.email;
    const activeEntries = job ? await readAll(svc.entities.TimeEntry, {organization_id: organization.id, employee_email: user.email.toLowerCase(), job_id: job.id, status: 'active'}) : [];
    const shift = activeEntries[0];
    const workDetails = {
      company: organization.name || '', timezone: organization.timezone || 'Pacific/Auckland',
      project: job?.title || '', job_id: job?.id || '', client: job?.client_name || '',
      site_address: job?.site_address || job?.arrival_address || '', scope: job?.scope_of_work || '',
      job_type: job?.job_type || '', time_entry_id: shift?.id || '', clock_in: shift?.clock_in || '',
      clock_out: shift?.clock_out || '', employee_position: employeeRecords[0]?.position || '',
    };
    const submission = await svc.entities.FormSubmission.create({
      organization_id: user.organization_id,
      form_template_id: form.id,
      form_title: form.title,
      employee_email: user.email.toLowerCase(),
      employee_name: employeeName,
      answers,
      question_snapshot: questions,
      work_details: workDetails,
      guidance_version: form.guidance_version || '',
      guidance_sources: form.guidance_sources || [],
      safe_to_start: form.form_type !== 'prestart' || (suppliedById.get('nz_ready') === 'Yes - ready to start safely' && suppliedById.get('nz_fitness') === 'Yes, safe for the planned tasks'),
      form_type: form.form_type,
      ...(reused ? {reused_from_submission_id: reused.id, no_new_hazards: body.no_new_hazards === true} : {}),
      submitted_at: new Date().toISOString(),
      ...(job ? { job_id: job.id, job_title: job.title } : {}),
    });

    if (assignment && submission.safe_to_start !== false) {
      await svc.entities.FormAssignment.update(assignment.id, {
        status: 'completed',
        completed_at: new Date().toISOString(),
        form_submission_id: submission.id,
      });
    }

    if (job && form.form_type === 'prestart') {
      const remaining = await prestartRequirements(svc, organization, user.email.toLowerCase(), job);
      if (!remaining.before.some((f: any) => f.form_type === 'prestart')) {
        const active = await readAll(svc.entities.TimeEntry, {organization_id: organization.id, employee_email: user.email.toLowerCase(), job_id: job.id, status: 'active'});
        const signature = String(suppliedById.get('nz_acknowledgement') || '').trim().slice(0, 300);
        for (const entry of active) await svc.entities.TimeEntry.update(entry.id, {
          prestart_pending: false,
          prestart_submission_id: submission.id,
          ...(signature ? { clock_in_signature: signature, clock_in_signed_at: submission.submitted_at } : {}),
        });
      }
    }
    return Response.json({ submission });
  } catch (error: any) {
    return fail(error?.message || 'Request failed', error.status || 500);
  }
}