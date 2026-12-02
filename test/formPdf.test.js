import test from 'node:test';
import assert from 'node:assert/strict';
import { createFormPdf } from '../src/lib/formPdf.js';
import { nzSafetyForm } from '../src/lib/nzSafety.js';
test('PDF retains work details and long answers across numbered pages',()=>{
 const doc=createFormPdf({id:'record-123',form_title:'Daily prestart',employee_name:'Test Worker',employee_email:'worker@example.test',submitted_at:'2026-12-02T00:00:00Z',work_details:{company:'Example Company',project:'Fibre Project',site_address:'123 Example Street',timezone:'Pacific/Auckland'},answers:Array.from({length:30},(_,i)=>({question_label:'Question '+i,answer:'Reviewed controls. '.repeat(40)+(i===29?'LAST-ANSWER-MARKER':'')}))});
 assert.ok(doc.getNumberOfPages()>2);
 const pdf=doc.output();assert.ok(pdf.includes('Fibre Project'));assert.ok(pdf.includes('LAST-ANSWER-MARKER'));assert.ok(pdf.includes('Page 1 of'));
});
test('NZ safety baseline is idempotent and retains site-specific questions',()=>{
 const form={form_type:'prestart',questions:[{id:'site',label:'Site-specific hazard',type:'text'}]};
 const first=nzSafetyForm(form),second=nzSafetyForm(first);
 assert.deepEqual(first,second);assert.equal(first.questions[0].id,'site');assert.ok(first.questions.find(q=>q.id==='nz_acknowledgement').fresh);
});
