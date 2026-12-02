import { jsPDF } from 'jspdf';

export function createFormPdf(submission) {
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  const details = submission.work_details || {};
  const timezone = details.timezone || 'Pacific/Auckland';
  const time = value => {
    if (!value) return 'Not recorded';
    try {return new Date(value).toLocaleString('en-NZ', {timeZone: timezone}) + ' (' + timezone + ')';}
    catch {return String(value);}
  };
  let y = 20;
  const line = (text, bold = false, size = 10) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
    const lines = doc.splitTextToSize(String(text ?? ''), 174);
    for (const value of lines) {
      if (y > 273) {doc.addPage(); y = 20;}
      doc.text(value, 18, y); y += size * 0.48;
    }
    y += 3;
  };
  line(submission.form_title || 'Completed form', true, 17);
  line('SAVED SUBMISSION - ' + (submission.id || 'ID not recorded'), false, 8);
  line('Company: ' + (details.company || 'Not recorded'));
  line('Employee: ' + (submission.employee_name || submission.employee_email || 'Not recorded'));
  line('Email: ' + (submission.employee_email || 'Not recorded'));
  line('Position: ' + (details.employee_position || 'Not recorded'));
  line('Project / job: ' + (details.project || submission.job_title || 'Not recorded'));
  line('Job reference: ' + (details.job_id || submission.job_id || 'Not recorded'));
  line('Client: ' + (details.client || 'Not recorded'));
  line('Site address: ' + (details.site_address || 'Not recorded'));
  line('Work scope: ' + (details.scope || 'Not recorded'));
  line('Submitted: ' + time(submission.submitted_at || submission.created_date));
  line('Shift reference: ' + (details.time_entry_id || 'Not clocked in at submission'));
  line('Clock-in at submission: ' + time(details.clock_in));
  line('Clock-out at submission: ' + time(details.clock_out));
  if (submission.reused_from_submission_id) {
    line('Quick-filled from saved submission: ' + submission.reused_from_submission_id);
    line('No new hazards confirmed today: ' + (submission.no_new_hazards === true ? 'Yes' : 'Not confirmed'));
  }
  if (submission.guidance_version) line('NZ guidance question set: ' + submission.guidance_version);
  if (submission.safe_to_start === false) line('UNRESOLVED SAFETY CONCERNS - DO NOT START WORK', true);
  line('Answers and acknowledgements', true, 13);
  for (const [index, answer] of (submission.answers || []).entries()) {
    line((index + 1) + '. ' + (answer.question_label || answer.question_id), true);
    const value = answer.answer;
    line(Array.isArray(value) ? value.join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? 'Not answered'));
  }
  line('This report records the submitted answers and work details available at submission. Later changes to the job or shift are not substituted.', false, 8);
  for (const source of submission.guidance_sources || []) { line(source.title, false, 8); line(source.url, false, 8); }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); doc.setFontSize(8);doc.setTextColor(100);
    doc.text('Cellwatch Workforce | Page ' + page + ' of ' + pages, 18, 289);
  }
  return doc;
}
