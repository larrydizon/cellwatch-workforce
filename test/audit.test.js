
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { readAll } from '../src/lib/readAll.js';

function fixture(actor='boss', extra={}) {
 const data = {
  User:[{id:'boss',email:'boss@a.test',role:'admin',organization_id:'a'}, {id:'worker',email:'worker@a.test',role:'user',organization_id:'a'}, {id:'outsider',email:'other@b.test',role:'user',organization_id:'b'}],
  Organization:[{id:'a',owner_email:'boss@a.test',member_emails:['boss@a.test','worker@a.test'],pending_invites:[],plan_status:'active',plan:'enterprise'}, {id:'b',owner_email:'other@b.test',member_emails:['other@b.test'],settings:{email_notifications:false}}],
  Employee:[{id:'employee',organization_id:'a',email:'worker@a.test',user_id:'worker',full_name:'Worker',is_active:true,custom_fields:{bank:'protected',nickname:'Old'}}],
  ProfileField:[{id:'pf1',organization_id:'a',key:'bank',admin_only:true},{id:'pf2',organization_id:'a',key:'nickname',admin_only:false}],
  ...extra
 };
 const calls=[];
 const matches=(r,q)=>Object.entries(q).every(([k,v])=>{
  if(v&&typeof v==='object')return Object.entries(v).every(([op,x])=>op==='$in'?x.includes(r[k]):op==='$ne'?r[k]!==x:op==='$lt'?r[k]<x:op==='$gte'?r[k]>=x:false);
  return r[k]===v;
 });
 const entities=new Proxy({}, {get:(_,name)=>({
  get:async id=>structuredClone((data[name]||[]).find(r=>r.id===id)),
  filter:async (q={},opts={},limit=200)=>{
   if(name==='User' && typeof opts==='object') throw Error('Not available for the User entity; use the app users endpoints');
   const rows=(data[name]||[]).filter(r=>matches(r,q));
   if(typeof opts==='string')return structuredClone(rows.slice(0,limit));
   const offset=Number(opts.cursor||0),size=opts.limit||200;
   return {items:structuredClone(rows.slice(offset,offset+size)),has_more:offset+size<rows.length,next_cursor:offset+size<rows.length?String(offset+size):undefined};
  },
  count:async q=>(data[name]||[]).filter(r=>matches(r,q)).length,
  update:async(id,fields)=>{calls.push({name,action:'update',id,fields});const row=(data[name]||[]).find(r=>r.id===id);if(!row)throw Error('not found');Object.assign(row,fields);return structuredClone(row)},
  create:async fields=>{const row={id:name+'-'+(data[name]||[]).length,...fields};(data[name]||=[]).push(row);calls.push({name,action:'create',fields});return structuredClone(row)},
  bulkCreate:async rows=>{(data[name]||=[]).push(...rows);return rows},
 })});
 const svc={entities,integrations:{Core:{SendEmail:async()=>{throw Error('Unexpected outbound email')}}}};
 const client={auth:{me:async()=>structuredClone(typeof actor==='string'?data.User.find(u=>u.id===actor):actor)},asServiceRole:svc};
 const cache=new Map();
 function load(file){
  const absolute=path.resolve(file);if(cache.has(absolute))return cache.get(absolute).exports;
  const source=fs.readFileSync(absolute,'utf8');
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true,fileName:absolute});
  const errors=compiled.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)||[];assert.equal(errors.length,0,absolute+' syntax');
  const module={exports:{}};cache.set(absolute,module);
  new Function('require','module','exports',compiled.outputText)((name)=>{
   if(name.startsWith('npm:@base44/sdk'))return {createClientFromRequest:()=>client};
   if(name==='base44:runtime')return {secrets:{get:()=> 'platform@example.test'}};
   if(name.startsWith('.'))return load(path.resolve(path.dirname(absolute),name));
   throw Error('Unexpected import '+name);
  },module,module.exports);
  return module.exports;
 }
 async function invoke(name,body){
  const handler=load('base44/functions/'+name+'/entry.ts').default;
  const response=await handler(new Request('https://test.invalid',{method:'POST',body:JSON.stringify(body)}));
  return {status:response.status,body:await response.json()};
 }
 return {data,calls,svc,client,load,invoke};
}

test('ignores supplied account IDs and repairs poisoned links without modifying another tenant',async()=>{
 const f=fixture();f.data.Employee[0].user_id='outsider';
 const r=await f.invoke('employeeCommand',{email:'worker@a.test',fields:{user_id:'outsider',full_name:'Changed',role:'supervisor'}});
 assert.equal(r.status,200);assert.equal(f.data.Employee[0].user_id,'worker');
 assert.equal(f.data.User.find(u=>u.id==='worker').role,'supervisor');
 assert.equal(f.data.User.find(u=>u.id==='outsider').role,'user');
 assert.ok(!f.calls.some(c=>c.name==='User'&&c.id==='outsider'));
});

test('offboarding archives the directory and revokes membership, role and invitations',async()=>{
 const f=fixture();f.data.Organization[0].pending_invites=[{email:'worker@a.test'}];
 const r=await f.invoke('employeeCommand',{action:'remove',email:'worker@a.test'});
 assert.equal(r.status,200);assert.equal(f.data.Employee[0].is_active,false);
 assert.equal(f.data.User[1].organization_id,'');assert.equal(f.data.User[1].role,'user');
 assert.ok(!f.data.Organization[0].member_emails.includes('worker@a.test'));assert.deepEqual(f.data.Organization[0].pending_invites,[]);
 const stale={...f.data.User[1],organization_id:'a'};
 const guard=f.load('base44/shared/membership.ts').requireMembership;
 await assert.rejects(()=>guard(f.svc,stale),e=>e.status===403);
 const worker=fixture('worker',f.data);
 assert.equal((await worker.invoke('employeeCommand',{fields:{full_name:'Back'}})).status,401);
});

test('owner and self removal are rejected',async()=>{
 const f=fixture();assert.equal((await f.invoke('employeeCommand',{action:'remove',email:'boss@a.test'})).status,409);
});

test('self profile updates preserve protected fields and ignore undefined custom keys',async()=>{
 const f=fixture('worker');
 const r=await f.invoke('employeeCommand',{fields:{custom_fields:{bank:'stolen',nickname:'New',unknown:'bad'},role:'admin'}});
 assert.equal(r.status,200);assert.deepEqual(f.data.Employee[0].custom_fields,{bank:'protected',nickname:'New'});
 assert.equal(f.data.User[1].role,'user');
});

test('overdue required assignments beyond the first page block clock-in',async()=>{
 const assignments=Array.from({length:205},(_,i)=>({id:'f'+i,organization_id:'a',employee_email:'worker@a.test',status:'overdue',form_template_id:i===204?'required':'optional'}));
 const f=fixture('worker',{FormAssignment:assignments,FormTemplate:[{id:'required',organization_id:'a',require_before_clockin:true,form_type:'prestart'}]});
 const r=await f.invoke('timeEntryCommand',{action:'clock_in'});
 assert.equal(r.status,409);assert.ok(!f.calls.some(c=>c.name==='TimeEntry'&&c.action==='create'));
});

test('clock-out followed by another clock-in leaves exactly one active shift',async()=>{
 const f=fixture('worker',{Job:[{id:'job',organization_id:'a',title:'Service call'}]});
 f.data.Organization[0].settings={capture_gps:false};
 const first=await f.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'});
 assert.equal(first.status,200);
 assert.equal((await f.invoke('timeEntryCommand',{action:'clock_out',entry_id:first.body.entry.id})).status,200);
 const second=await f.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'});
 assert.equal(second.status,200);
 assert.equal(f.data.TimeEntry.filter(entry=>entry.status==='active').length,1);
 assert.equal(f.data.TimeEntry.filter(entry=>entry.status==='pending_approval').length,1);
});

test('live dashboard deduplicates an employee and refreshes after time-clock changes',()=>{
 const f=fixture();const {uniqueActiveEntries}=f.load('src/lib/activeEntries.js');
 const rows=uniqueActiveEntries([
  {id:'old',employee_email:'worker@a.test',status:'active',clock_in:'2026-12-08T01:00:00Z'},
  {id:'new',employee_email:'WORKER@a.test',status:'active',clock_in:'2026-12-08T02:00:00Z'},
  {id:'other',employee_email:'other@a.test',status:'active',clock_in:'2026-12-08T03:00:00Z'},
  {id:'closed',employee_email:'closed@a.test',status:'pending_approval',clock_in:'2026-12-08T04:00:00Z'},
 ]);
 assert.deepEqual(rows.map(row=>row.id),['other','new']);
 const clock=fs.readFileSync('src/pages/TimeClock.jsx','utf8');
 const dashboard=fs.readFileSync('src/pages/Dashboard.jsx','utf8');
 assert.match(clock,/dashboard-time-entries/);assert.match(clock,/workforce-calendar/);
 assert.match(dashboard,/refetchInterval: showAdminView \? 15000/);
});

for(const [actor,action] of [['worker','clock_out'],['boss','admin_clock_out']])test(action+' closes a running break and excludes it from payable hours',async()=>{
 const now=Date.now();const f=fixture(actor,{TimeEntry:[{id:'shift',organization_id:'a',employee_email:'worker@a.test',status:'active',clock_in:new Date(now-9*3600000).toISOString(),break_minutes:30,break_start:new Date(now-3600000).toISOString()}]});
 assert.equal((await f.invoke('timeEntryCommand',{action,entry_id:'shift'})).status,200);
 assert.equal(f.data.TimeEntry[0].total_hours,7.5);assert.ok(f.data.TimeEntry[0].break_end);
 assert.ok(Math.abs(f.data.TimeEntry[0].break_minutes-90)<0.1);
});

test('tenant sweep cannot close another tenant shifts',async()=>{
 const clock_in=new Date(Date.now()-10*3600000).toISOString();
 const f=fixture('boss',{TimeEntry:[{id:'sa',organization_id:'a',employee_email:'worker@a.test',status:'active',clock_in},{id:'sb',organization_id:'b',employee_email:'other@b.test',status:'active',clock_in}]});
 const r=await f.invoke('autoClockOutSweep',{});assert.equal(r.status,200);
 assert.equal(f.data.TimeEntry[0].status,'pending_approval');assert.equal(f.data.TimeEntry[1].status,'active');
});

test('overdue sweep is tenant scoped and reads beyond 200 assignments',async()=>{
 const f=fixture('boss',{FormAssignment:Array.from({length:205},(_,i)=>({id:'fa'+i,organization_id:'a',status:'pending',due_date:'2020-01-01'})).concat({id:'foreign',organization_id:'b',status:'pending',due_date:'2020-01-01'})});
 const r=await f.invoke('flagOverdueForms',{});assert.equal(r.status,200);assert.equal(r.body.flagged,205);
 assert.equal(f.data.FormAssignment.at(-1).status,'pending');
});

test('only platform owner gets global maintenance scope',async()=>{
 const f=fixture();const scope=f.load('base44/shared/maintenance.ts').maintenanceScope;
 assert.deepEqual(await scope(f.svc,{email:'platform@example.test'}),{});
 await assert.rejects(()=>scope(f.svc,f.data.User[1]),e=>e.status===403);
});

test('pagination loads all rows and fails closed for repeated cursors',async()=>{
 const f=fixture('boss',{TimeEntry:Array.from({length:605},(_,i)=>({id:String(i),organization_id:'a'}))});
 assert.equal((await readAll(f.svc.entities.TimeEntry,{organization_id:'a'})).length,605);
 await assert.rejects(()=>readAll({filter:async()=>({items:[],has_more:true,next_cursor:'same'})}),/Incomplete pagination/);
});

test('historical payroll query returns the full selected period despite newer entries',async()=>{
 const f=fixture('boss',{TimeEntry:[...Array.from({length:600},(_,i)=>({id:'new'+i,organization_id:'a',status:'approved',clock_in:'2026-12-01T00:00:00Z'})),...Array.from({length:605},(_,i)=>({id:'old'+i,organization_id:'a',status:'approved',clock_in:'2026-10-15T00:00:00Z'}))]});
 const result=await readAll(f.svc.entities.TimeEntry,{organization_id:'a',status:'approved',clock_in:{$gte:'2026-10-01T00:00:00Z',$lt:'2026-11-01T00:00:00Z'}});
 assert.equal(result.length,605);assert.ok(result.every(r=>r.id.startsWith('old')));
});

test('archived membership cannot be reclaimed through a stale invitation',async()=>{
 const f=fixture('worker');f.data.User[1].organization_id='';f.data.Employee[0].is_active=false;
 f.data.Organization[0].pending_invites=[{email:'worker@a.test'}];
 const r=await f.invoke('organizationCommand',{action:'claim_invite'});assert.equal(r.status,200);assert.equal(r.body.organization,null);
});

test('time entries cannot be created directly by app users to bypass clock-in checks',()=>{
 const schema=JSON.parse(fs.readFileSync('base44/entities/TimeEntry.jsonc','utf8'));
 assert.deepEqual(schema.rls.create,{user_condition:{collaborator_role:'editor'}});
});

test('clock-in requires a job for workers, owners and manager-assisted shifts',async()=>{
 for(const [actor,action] of [['worker','clock_in'],['boss','clock_in'],['boss','admin_clock_in']]){
  const f=fixture(actor);
  const result=await f.invoke('timeEntryCommand',{action,employee_email:'worker@a.test'});
  assert.equal(result.status,409);
  assert.match(result.body.error,/Select the job/);
  assert.ok(!f.calls.some(c=>c.name==='TimeEntry'&&c.action==='create'));
 }
});

test('free timekeeping does not require GPS unless the platform owner enables the module',async()=>{
 const make=()=>fixture('worker',{Job:[{id:'job',organization_id:'a',title:'Basic shift'}]});
 const free=make();free.data.Organization[0].plan='free';
 assert.equal((await free.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'})).status,200);
 const enabled=make();enabled.data.Organization[0].plan='free';enabled.data.Organization[0].settings={module_overrides:{gps:true}};
 const blocked=await enabled.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'});
 assert.equal(blocked.status,409);assert.match(blocked.body.error,/GPS location is required/);
});

test('company billing is view-only and platform controls stay out of subscriber pages',()=>{
 const billing=fs.readFileSync('src/pages/Billing.jsx','utf8');
 assert.doesNotMatch(billing,/createCheckoutSession|createPortalSession|ModuleSettingsCard/);
 const details=fs.readFileSync('src/components/owner/WorkspaceDetailDialog.jsx','utf8');
 assert.match(details,/WorkspaceDetailsForm/);assert.match(details,/WorkspaceModuleAccess/);
});

test('assistant receives real role-scoped jobs, schedules, time, forms and locations',async()=>{
 const worker=fixture('worker',{
  Job:[{id:'job',organization_id:'a',title:'Fibre install',job_number:'J-7',assigned_workers:['worker@a.test'],status:'in_progress'}],
  Shift:[{id:'shift',organization_id:'a',assigned_to:'worker@a.test',title:'Morning work',job_title:'Fibre install',start_time:'2026-12-07T19:00:00Z',end_time:'2026-12-08T03:00:00Z',status:'scheduled'}],
  TimeEntry:[{id:'time',organization_id:'a',employee_email:'worker@a.test',job_title:'Fibre install',clock_in:'2026-12-07T19:00:00Z',status:'active'}],
  FormAssignment:[{id:'form',organization_id:'a',employee_email:'worker@a.test',form_title:'Pre-start',job_title:'Fibre install',status:'pending'}],
  LocationPoint:[{id:'loc',organization_id:'a',employee_email:'worker@a.test',latitude:-36.85,longitude:174.76,captured_at:'2026-12-07T19:05:00Z'}],
  PresenceCheck:[{id:'presence',organization_id:'a',employee_email:'worker@a.test',check_type:'location',captured_at:'2026-12-07T19:06:00Z'}],
 });
 let workerPrompt='';worker.svc.integrations.Core.InvokeLLM=async({prompt})=>{workerPrompt=prompt;return 'Worker answer'};
 const workerResult=await worker.invoke('companyAssistant',{action:'ask',question:'What is happening with my work?'});
 assert.equal(workerResult.status,200);assert.equal(workerResult.body.answer,'Worker answer');
 for(const expected of ['MY ASSIGNED JOBS','Fibre install','MY SCHEDULED SHIFTS','MY TIME ENTRIES','MY FORM ASSIGNMENTS','-36.85, 174.76'])assert.match(workerPrompt,new RegExp(expected));

 const admin=fixture('boss',{
  Job:[{id:'job',organization_id:'a',title:'Fibre install',assigned_workers:['worker@a.test'],status:'in_progress'}],
  Shift:[{id:'shift',organization_id:'a',assigned_to:'worker@a.test',assigned_name:'Worker',title:'Morning work',start_time:'2026-12-07T19:00:00Z',end_time:'2026-12-08T03:00:00Z',status:'scheduled'}],
  TimeEntry:[{id:'time',organization_id:'a',employee_email:'worker@a.test',employee_name:'Worker',job_title:'Fibre install',clock_in:'2026-12-07T19:00:00Z',status:'active'}],
  FormAssignment:[{id:'form',organization_id:'a',employee_email:'worker@a.test',employee_name:'Worker',form_title:'Pre-start',status:'pending'}],
 });
 let adminPrompt='';admin.svc.integrations.Core.InvokeLLM=async({prompt})=>{adminPrompt=prompt;return 'Admin answer'};
 const adminResult=await admin.invoke('companyAssistant',{action:'ask',question:'What is happening in the company?'});
 assert.equal(adminResult.status,200);assert.equal(adminResult.body.answer,'Admin answer');
 for(const expected of ['company-wide records','1 clocked in','TIME ENTRIES','Worker','Fibre install','FORM ASSIGNMENTS'])assert.match(adminPrompt,new RegExp(expected));
});

test('GPS enforcement rejects manual, missing and manager-assisted clock-ins',async()=>{
 const setup=(actor='worker')=>{
  const f=fixture(actor,{Job:[{id:'job',organization_id:'a',title:'Install cabling'}]});
  f.data.FormTemplate=[{id:'pre',organization_id:'a',form_type:'prestart',is_active:true,questions:[]}];
  f.data.FormSubmission=[{id:'done',organization_id:'a',form_template_id:'pre',employee_email:'worker@a.test',job_id:'job',submitted_at:new Date().toISOString(),safe_to_start:true}];
  return f;
 };
 const validGps={clock_in_lat:-36.85,clock_in_lng:174.76,clock_in_location_source:'gps',location_accuracy:5,location_captured_at:Date.now()};
 assert.equal((await setup().invoke('timeEntryCommand',{action:'clock_in',job_id:'job',...validGps})).status,200);
 assert.equal((await setup().invoke('timeEntryCommand',{action:'clock_in',job_id:'job',...validGps,clock_in_location_source:'manual'})).status,409);
 assert.equal((await setup().invoke('timeEntryCommand',{action:'clock_in',job_id:'job'})).status,409);
 const manager=await setup('boss').invoke('timeEntryCommand',{action:'admin_clock_in',employee_email:'worker@a.test',job_id:'job',...validGps});
 assert.equal(manager.status,409);assert.match(manager.body.error,/own device/);
});

test('clock-in accepts unassigned company jobs, requires selection and rejects other companies',async()=>{
 for(const action of ['clock_in','admin_clock_in']){
  const f=fixture(action==='clock_in'?'worker':'boss',{Job:[{id:'job',organization_id:'a',title:'Install cabling',assigned_workers:['someone-else@a.test'],open_to_all:false}]});
  f.data.FormTemplate=[{id:'pre',organization_id:'a',form_type:'prestart',is_active:true,questions:[]}];
  f.data.FormSubmission=[{id:'pre-done',organization_id:'a',form_template_id:'pre',employee_email:'worker@a.test',job_id:'job',submitted_at:new Date().toISOString(),safe_to_start:true}];
  if(action==='admin_clock_in') f.data.Organization[0].settings={capture_gps:false};
  const gps=action==='clock_in'?{clock_in_lat:-36.85,clock_in_lng:174.76,clock_in_location_source:'gps',location_accuracy:5,location_captured_at:Date.now()}:{};
  const result=await f.invoke('timeEntryCommand',{action,employee_email:'worker@a.test',job_id:'job',...gps});
  assert.equal(result.status,200);
  assert.equal(result.body.entry.job_id,'job');
  assert.equal(result.body.entry.job_title,'Install cabling');
  const optional=fixture(action==='clock_in'?'worker':'boss');
  optional.data.Organization[0].settings={require_job_clockin:false};
  assert.equal((await optional.invoke('timeEntryCommand',{action,employee_email:'worker@a.test'})).status,409);
  const foreign=fixture(action==='clock_in'?'worker':'boss',{Job:[{id:'foreign',organization_id:'b',title:'Other company job'}]});
  assert.equal((await foreign.invoke('timeEntryCommand',{action,employee_email:'worker@a.test',job_id:'foreign'})).status,404);
 }
});

test('address lookup is manager-only, tenant-scoped and returns address matches',async()=>{
 const originalFetch=globalThis.fetch;
 let fetchCalls=0;
 globalThis.fetch=async url=>{
  fetchCalls++;
  assert.equal(new URL(url).hostname,'photon.komoot.io');
  assert.equal(new URL(url).searchParams.get('q'),'1 Queen Street, Auckland, New Zealand');
  return Response.json({features:[
   {geometry:{coordinates:[174.76,-36.85]},properties:{housenumber:'1',street:'Queen Street',city:'Auckland',country:'New Zealand'}},
   {geometry:{coordinates:[999,-36]},properties:{name:'Invalid'}}
  ]});
 };
 try{
  const jobs={Job:[{id:'job',organization_id:'a'},{id:'foreign',organization_id:'b'}]};
  assert.equal((await fixture('worker',jobs).invoke('geocodeJobAddress',{job_id:'job',address:'1 Queen Street, Auckland, New Zealand'})).status,403);
  assert.equal((await fixture('boss',jobs).invoke('geocodeJobAddress',{job_id:'foreign',address:'1 Queen Street, Auckland, New Zealand'})).status,404);
  assert.equal((await fixture('boss',jobs).invoke('geocodeJobAddress',{job_id:'job',address:'short'})).status,400);
  const f=fixture('boss',jobs);
  const result=await f.invoke('geocodeJobAddress',{job_id:'job',address:'1 Queen Street, Auckland, New Zealand'});
  assert.equal(result.status,200);
  assert.deepEqual(result.body.matches,[{label:'1 Queen Street, Auckland, New Zealand',lat:-36.85,lng:174.76}]);
  await f.invoke('geocodeJobAddress',{job_id:'job',address:'1 Queen Street, Auckland, New Zealand'});
  assert.equal(fetchCalls,1);
 }finally{globalThis.fetch=originalFetch}
});

test('address lookup reports provider failures without saving a location',async()=>{
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async()=>new Response('',{status:503});
 try{
  const f=fixture('boss',{Job:[{id:'job',organization_id:'a'}]});
  const result=await f.invoke('geocodeJobAddress',{job_id:'job',address:'1 Queen Street, Auckland, New Zealand'});
  assert.equal(result.status,503);
  assert.ok(!f.calls.some(call=>call.name==='Job'));
 }finally{globalThis.fetch=originalFetch}
});

test('location tracking stores a sequence of GPS readings for one active shift',async()=>{
 const f=fixture('worker',{
  Employee:[{id:'employee',organization_id:'a',email:'worker@a.test',full_name:'Worker',is_active:true,location_consent:true}],
  TimeEntry:[{id:'shift',organization_id:'a',employee_email:'worker@a.test',status:'active',clock_in:new Date().toISOString()}],
 });
 for(const [latitude,longitude] of [[-36.8500,174.7600],[-36.8502,174.7603],[-36.8505,174.7607]]){
  const result=await f.invoke('locationCommand',{action:'record',entry_id:'shift',latitude,longitude,accuracy:6});
  assert.equal(result.status,200);
 }
 assert.equal(f.data.LocationPoint.length,3);
 assert.ok(f.data.LocationPoint.every(point=>point.time_entry_id==='shift'&&point.employee_email==='worker@a.test'));
});

test('GPS trail runs across the app, wakes with Chrome and renders every reading as a dot',()=>{
 const layout=fs.readFileSync('src/components/layout/AppLayout.jsx','utf8');
 const tracker=fs.readFileSync('src/components/timeclock/ActiveLocationTracker.jsx','utf8');
 const hook=fs.readFileSync('src/hooks/useLocationTrail.js','utf8');
 const map=fs.readFileSync('src/components/location/TrailMap.jsx','utf8');
 assert.match(layout,/ActiveLocationTracker/);assert.match(tracker,/tracking_interval_ms/);
 assert.match(hook,/visibilitychange/);assert.match(hook,/addEventListener\('focus'/);assert.match(hook,/Math\.max\(5000/);
 assert.match(map,/CircleMarker/);assert.match(map,/Reading \{index \+ 1\}/);assert.match(map,/fitBounds/);
});

test('open breaks pause effective shift duration',()=>{
 const f=fixture();const {elapsedHours}=f.load('base44/shared/shiftLimits.ts');
 assert.equal(elapsedHours({clock_in:'2026-01-01T00:00:00Z',break_minutes:30,break_start:'2026-01-01T08:00:00Z'},new Date('2026-01-01T09:00:00Z')),7.5);
});

test('sensitive writes require an editor and workers can read their assigned forms',()=>{
 const schema=n=>JSON.parse(fs.readFileSync('base44/entities/'+n+'.jsonc','utf8'));
 const gate={user_condition:{collaborator_role:'editor'}};
 for(const n of ['TimeEntry','Employee','FormAssignment','FormSubmission'])assert.deepEqual(schema(n).rls.update,gate);
 assert.ok(schema('FormAssignment').rls.read.$and[1].$or.some(r=>r['data.employee_email']==='{{user.email}}'));
 for(const key of ['organization_id','user_level','custom_fields','hourly_rate','overtime_multiplier','ird_number','contract_type','employment_type'])assert.deepEqual(schema('User').properties[key].rls.update,gate);
});



test('first sign-in invite claim is idempotent when Base44 already attached the employee', async()=>{
 const f=fixture('worker');
 const result=await f.invoke('organizationCommand',{action:'claim_invite'});
 assert.equal(result.status,200);
 assert.equal(result.body.organization.id,'a');
 assert.equal(result.body.already_member,true);
});

test('login opens the MFA enrollment flow instead of surfacing a first-login conflict',()=>{
 const login=fs.readFileSync('src/pages/Login.jsx','utf8');
 const register=fs.readFileSync('src/pages/Register.jsx','utf8');
 assert.match(login,/loginWithMfa/);
 assert.match(login,/mfa_session_token/);
 assert.match(login,/MfaFlow/);
 assert.doesNotMatch(login,/loginViaEmailPassword/);
 assert.match(register,/employee invitation already exists/);
});

test('invitation uses runtime users API once and reports accepted sending', async () => {
 const f=fixture();const sent=[];
 f.client.users={inviteUser:async(email,role)=>sent.push({email,role})};
 const r=await f.invoke('employeeCommand',{action:'invite',email:'new@a.test',full_name:'New Employee',role:'user'});
 assert.equal(r.status,200);assert.equal(r.body.sent,true);
 assert.equal(r.body.entry.invite_status,'sent');
 assert.ok(r.body.entry.invite_sent_at);
 assert.equal(f.data.Employee.find(e=>e.email==='new@a.test').invite_status,'sent');
 assert.deepEqual(sent,[{email:'new@a.test',role:'user'}]);
 assert.equal(f.data.Employee.filter(e=>e.email==='new@a.test').length,1);
 assert.ok(f.data.Organization[0].pending_invites.some(i=>i.email==='new@a.test'));
});

test('invitation rejection is explicit and retry reuses the employee record', async () => {
 const f=fixture();let attempts=0;
 f.client.users={inviteUser:async()=>{attempts++;throw {data:{detail:'Email sending is unavailable'}}}};
 const body={action:'invite',email:'new@a.test',role:'user'};
 for(let i=0;i<2;i++){
  const r=await f.invoke('employeeCommand',body);
  assert.equal(r.body.sent,false);assert.equal(r.body.directory_saved,true);
  assert.equal(r.body.entry.invite_status,'failed');
  assert.equal(r.body.entry.invite_error,'Email sending is unavailable');
  assert.equal(r.body.error,'Email sending is unavailable');
 }
 assert.equal(attempts,2);assert.equal(f.data.Employee.filter(e=>e.email==='new@a.test').length,1);
});

test('invalid email and exhausted seats never call invitation service', async () => {
 const f=fixture();let sends=0;f.client.users={inviteUser:async()=>{sends++}};
 assert.equal((await f.invoke('employeeCommand',{action:'invite',email:'bad'})).status,400);
 f.data.Organization[0].seat_limit=1;
 assert.equal((await f.invoke('employeeCommand',{action:'invite',email:'new@a.test'})).status,409);
 assert.equal(sends,0);
});

test('audit failure after accepted invitation does not misreport delivery failure', async () => {
 const f=fixture();f.client.users={inviteUser:async()=>{}};
 f.data.AuditLog={push:()=>{throw Error('Audit unavailable')}};
 const r=await f.invoke('employeeCommand',{action:'invite',email:'new@a.test'});
 assert.equal(r.body.sent,true);
});


test('successful retry replaces failed invitation status without duplicating the employee', async () => {
 const f=fixture();f.client.users={inviteUser:async()=>{throw Error('Provider unavailable')}};
 const body={action:'invite',email:'new@a.test',role:'user'};
 assert.equal((await f.invoke('employeeCommand',body)).body.entry.invite_status,'failed');
 f.client.users.inviteUser=async()=>{};
 const result=await f.invoke('employeeCommand',body);
 assert.equal(result.body.entry.invite_status,'sent');
 assert.equal(result.body.entry.invite_error,'');
 assert.equal(f.data.Employee.filter(e=>e.email==='new@a.test').length,1);
});


test('new employee invitation works when User cursor API is unavailable', async () => {
 const f=fixture();let sent=0;
 f.client.users={inviteUser:async()=>{sent++}};
 const r=await f.invoke('employeeCommand',{action:'invite',email:'brand-new@a.test',role:'user'});
 assert.equal(r.status,200);assert.equal(r.body.sent,true);assert.equal(sent,1);
 assert.equal(r.body.entry.email,'brand-new@a.test');
 assert.equal(r.body.entry.invite_status,'sent');
});

test('agent message approval is company-scoped and never sends during preparation', async()=>{
 const f=fixture('boss');
 const prepared=await f.invoke('prepareAgentMessage',{subject:'Clock-in reminder',message:'Please clock in for your scheduled job.',channel:'chat',recipients:'selected',emails:['worker@a.test','other@b.test']});
 assert.equal(prepared.status,200);assert.equal(prepared.body.confirmation_required,true);assert.equal(prepared.body.recipient_count,1);
 const approval=f.data.AgentMessageApproval[0];
 assert.equal(approval.status,'pending');assert.deepEqual(approval.recipient_emails,['worker@a.test']);
 assert.ok(!f.calls.some(call=>['Notification','Conversation','Message'].includes(String(call.name))));
});

test('employees cannot prepare or send agent team messages', async()=>{
 const f=fixture('worker',{AgentMessageApproval:[{id:'approval',organization_id:'a',requested_by:'worker@a.test',status:'pending',expires_at:new Date(Date.now()+60000).toISOString()}]});
 assert.equal((await f.invoke('prepareAgentMessage',{message:'Test'})).status,403);
 assert.equal((await f.invoke('sendAgentMessage',{approval_id:'approval'})).status,403);
});

test('confirmed agent chat sends once and records the result', async()=>{
 const f=fixture('boss');
 const prepared=await f.invoke('prepareAgentMessage',{subject:'Daily update',message:'Please check your assigned work.',channel:'chat',recipients:'all'});
 const sent=await f.invoke('sendAgentMessage',{approval_id:prepared.body.approval_id});
 assert.equal(sent.status,200);assert.equal(sent.body.sent,true);assert.equal(sent.body.recipients,1);
 assert.equal(f.data.AgentMessageApproval[0].status,'sent');
 assert.equal(f.data.Notification.length,1);assert.equal(f.data.Conversation.length,1);assert.equal(f.data.Message.length,1);
 const repeat=await f.invoke('sendAgentMessage',{approval_id:prepared.body.approval_id});
 assert.equal(repeat.status,409);assert.match(repeat.body.error,/already sent/);
});

test('agent cannot directly send messages or write application entities',()=>{
 const config=JSON.parse(fs.readFileSync('base44/agents/cellwatch_workforce.jsonc','utf8'));
 const functions=config.tool_configs.map(tool=>tool.function_name);
 assert.deepEqual(functions,['companyAssistant','prepareAgentMessage']);
 assert.ok(!functions.includes('sendAgentMessage'));
 assert.doesNotMatch(JSON.stringify(config),/entity_name|entities/);
 const chat=fs.readFileSync('src/components/assistant/AssistantChat.jsx','utf8');
 const toolCard=fs.readFileSync('src/components/assistant/AgentToolCall.jsx','utf8');
 assert.match(chat,/base44\.agents\.addMessage/);assert.match(toolCard,/Confirm send/);assert.match(toolCard,/sendAgentMessage/);
});

function prestartFixture(actor='worker') {
 const f=fixture(actor,{Job:[{id:'job',organization_id:'a',title:'Fibre installation',site_address:'1 Test Road',assigned_workers:['worker@a.test'],arrival_prompt_enabled:true,arrival_lat:-36.85,arrival_lng:174.76,arrival_radius_m:150}],FormTemplate:[{id:'pre',organization_id:'a',title:'Daily pre-start',form_type:'prestart',is_active:true,questions:[]}],FormAssignment:[{id:'assign',organization_id:'a',form_template_id:'pre',form_type:'prestart',employee_email:'worker@a.test',job_id:'job',status:'pending'}]});
 return f;
}
function readyAnswers(f, overrides={}) {
 const form=f.load('base44/shared/nzSafety.ts').nzSafetyForm(f.data.FormTemplate[0]);
 return form.questions.map(q=>({question_id:q.id,question_label:q.label,answer:overrides[q.id] ?? (q.id==='nz_ready'?'Yes - ready to start safely':q.id==='nz_fitness'?'Yes, safe for the planned tasks':q.type==='signature'?'Worker signed today':'Reviewed for this job today')}));
}
test('a job-level pre-start applies daily to every employee assigned to that job', async()=>{
 const f=prestartFixture();f.data.Organization[0].settings={capture_gps:false};
 f.data.FormAssignment=[{id:'job-rule',organization_id:'a',form_template_id:'pre',form_type:'prestart',assignment_scope:'job',job_id:'job',status:'completed'}];
 const blocked=await f.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'});
 assert.equal(blocked.status,409);assert.match(blocked.body.error,/required form/);
 const form=f.load('base44/shared/nzSafety.ts').nzSafetyForm(f.data.FormTemplate[0]);
 f.data.FormSubmission=[{id:'today',organization_id:'a',employee_email:'worker@a.test',form_template_id:'pre',job_id:'job',submitted_at:new Date().toISOString(),answers:readyAnswers(f),question_snapshot:form.questions,safe_to_start:true}];
 assert.equal((await f.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'})).status,200);
});

test('yesterday reuse remains compatible when only the fresh signature wording changed',async()=>{
 const f=prestartFixture();const form=f.load('base44/shared/nzSafety.ts').nzSafetyForm(f.data.FormTemplate[0]);
 const oldQuestions=form.questions.map(question=>question.id==='nz_acknowledgement'?{...question,label:'Yesterday signature wording'}:question);
 f.data.FormSubmission=[{id:'yesterday-label',organization_id:'a',employee_email:'worker@a.test',form_template_id:'pre',job_id:'job',submitted_at:new Date(Date.now()-86400000).toISOString(),answers:readyAnswers(f),question_snapshot:oldQuestions,safe_to_start:true}];
 const saved=await f.invoke('submitForm',{action:'saved_answers',form_template_id:'pre',job_id:'job'});
 assert.equal(saved.status,200);assert.equal(saved.body.saved.id,'yesterday-label');
});

test('job assignment UI exposes the daily entire-crew rule',()=>{
 const source=fs.readFileSync('src/components/forms/AssignFormModal.jsx','utf8');
 assert.match(source,/Require daily for the entire job crew/);assert.match(source,/assignment_scope: 'job'/);
});

test('admin dashboard uses the actionable workforce calendar instead of the empty shared calendar',()=>{
 const overview=fs.readFileSync('src/components/dashboard/WorkforceOverview.jsx','utf8');
 const dashboard=fs.readFileSync('src/pages/Dashboard.jsx','utf8');
 assert.doesNotMatch(overview,/AdminCalendar/);
 assert.match(overview,/Company Schedule & Clock-ins/);
 assert.match(overview,/calendarMembers/);
 assert.match(dashboard,/listDirectoryMembers/);
 assert.match(dashboard,/Job\.list\('-created_date', 200\)/);
});

test("today's work includes active job clock-ins and clearly identifies unassigned clock-ins",()=>{
 const overview=fs.readFileSync('src/components/dashboard/WorkforceOverview.jsx','utf8');
 const list=fs.readFileSync('src/components/dashboard/TodayJobsList.jsx','utf8');
 assert.match(overview,/activeWorkers\.forEach/);
 assert.match(overview,/unassignedActive/);
 assert.match(list,/No job assigned/);
 assert.match(list,/Needs assignment/);
});

test('admins can show, hide and create dashboard widgets',()=>{
 const manager=fs.readFileSync('src/components/dashboard/DashboardWidgetManager.jsx','utf8');
 const overview=fs.readFileSync('src/components/dashboard/WorkforceOverview.jsx','utf8');
 assert.match(manager,/Customize dashboard/);
 assert.match(manager,/dashboard_widgets/);
 assert.match(manager,/Create a custom widget/);
 assert.match(overview,/widgetIsVisible/);
 assert.match(overview,/dashboardWidgets\.custom/);
});

test('no assigned pre-start means no form gate before clock-in', async()=>{
 const f=prestartFixture();f.data.Organization[0].settings={capture_gps:false};f.data.FormAssignment=[];
 const result=await f.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'});
 assert.equal(result.status,200);
});
test('a pre-start assigned to different work does not block clock-in', async()=>{
 const f=prestartFixture();f.data.Organization[0].settings={capture_gps:false};f.data.FormAssignment[0].job_id='other-job';
 assert.equal((await f.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'})).status,200);
});
test('a general pre-start applies only to work assigned to that employee', async()=>{
 const f=prestartFixture();f.data.Organization[0].settings={capture_gps:false};delete f.data.FormAssignment[0].job_id;
 f.data.Job[0].assigned_workers=['someone-else@a.test'];
 assert.equal((await f.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'})).status,200);
});
test('manual and manager clock-in require today safe pre-start for selected job', async()=>{
 for(const actor of ['worker','boss']){
 const f=prestartFixture(actor);f.data.Organization[0].settings={capture_gps:false};const action=actor==='worker'?'clock_in':'admin_clock_in';
 assert.equal((await f.invoke('timeEntryCommand',{action,job_id:'job',employee_email:'worker@a.test'})).status,409);
 f.data.FormSubmission=[{id:'done',organization_id:'a',employee_email:'worker@a.test',form_template_id:'pre',job_id:'job',submitted_at:new Date().toISOString(),safe_to_start:true}];
 assert.equal((await f.invoke('timeEntryCommand',{action,job_id:'job',employee_email:'worker@a.test'})).status,200);
 }
});
test('arrival clocks in first only with fresh accurate in-radius assigned location', async()=>{
 const body={action:'clock_in',job_id:'job',clock_in_source:'arrival',clock_in_location_source:'gps',clock_in_lat:-36.85,clock_in_lng:174.76,location_accuracy:5,location_captured_at:Date.now()};
 const f=prestartFixture();const result=await f.invoke('timeEntryCommand',body);
 assert.equal(result.status,200);assert.equal(result.body.entry.prestart_pending,true);
 const status=await f.invoke('timeEntryCommand',{action:'prestart_status',job_id:'job'});
 assert.equal(status.body.before[0].id,'pre');
 for(const changes of [{clock_in_lat:0},{location_captured_at:Date.now()-60000},{location_accuracy:500}]){
  assert.equal((await prestartFixture().invoke('timeEntryCommand',{...body,...changes})).status,409);
 }
 const disabled=prestartFixture();disabled.data.Job[0].arrival_prompt_enabled=false;
 assert.equal((await disabled.invoke('timeEntryCommand',body)).status,409);
});
test('fresh submitted pre-start clears arrival reminder and records job details', async()=>{
 const f=prestartFixture();f.data.TimeEntry=[{id:'shift',organization_id:'a',employee_email:'worker@a.test',job_id:'job',status:'active',clock_in:new Date().toISOString(),prestart_pending:true}];
 const result=await f.invoke('submitForm',{form_template_id:'pre',job_id:'job',answers:readyAnswers(f)});
 assert.equal(result.status,200);assert.equal(result.body.submission.safe_to_start,true);
 assert.equal(result.body.submission.work_details.site_address,'1 Test Road');
 assert.equal(result.body.submission.work_details.time_entry_id,'shift');
 assert.equal(f.data.TimeEntry[0].prestart_pending,false);
});
test('daily pre-start signature is linked to manual and arrival clock-ins', async()=>{
 const manual=prestartFixture();manual.data.Organization[0].settings={capture_gps:false};
 const form=manual.load('base44/shared/nzSafety.ts').nzSafetyForm(manual.data.FormTemplate[0]);
 manual.data.FormSubmission=[{id:'signed-today',organization_id:'a',employee_email:'worker@a.test',form_template_id:'pre',job_id:'job',submitted_at:new Date().toISOString(),answers:readyAnswers(manual,{nz_acknowledgement:'Worker Daily Signature'}),question_snapshot:form.questions,safe_to_start:true}];
 const clocked=await manual.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'});
 assert.equal(clocked.status,200);assert.equal(clocked.body.entry.prestart_submission_id,'signed-today');
 assert.equal(clocked.body.entry.clock_in_signature,'Worker Daily Signature');assert.ok(clocked.body.entry.clock_in_signed_at);

 const arrival=prestartFixture();arrival.data.TimeEntry=[{id:'arrival-shift',organization_id:'a',employee_email:'worker@a.test',job_id:'job',status:'active',clock_in:new Date().toISOString(),prestart_pending:true}];
 const submitted=await arrival.invoke('submitForm',{form_template_id:'pre',job_id:'job',answers:readyAnswers(arrival,{nz_acknowledgement:'Arrival Signature'})});
 assert.equal(submitted.status,200);assert.equal(arrival.data.TimeEntry[0].prestart_submission_id,submitted.body.submission.id);
 assert.equal(arrival.data.TimeEntry[0].clock_in_signature,'Arrival Signature');assert.ok(arrival.data.TimeEntry[0].clock_in_signed_at);
});

test('pre-start reuse asks about new hazards and requires a fresh clock-in signature',()=>{
 const reuse=fs.readFileSync('src/components/forms/SavedAnswers.jsx','utf8');
 const prestart=fs.readFileSync('src/components/forms/PreStartFormModal.jsx','utf8');
 const assigned=fs.readFileSync('src/components/forms/CompleteFormModal.jsx','utf8');
 assert.match(reuse,/Have any new hazards or changed site conditions/);assert.match(reuse,/No — reuse yesterday/);assert.match(reuse,/Yes — update form/);
 assert.match(prestart,/clock-in signature/);assert.match(assigned,/assignment\?\.job_id/);
});

test('unsafe pre-start is saved but cannot satisfy the clock-in requirement', async()=>{
 const f=prestartFixture();
 const result=await f.invoke('submitForm',{form_template_id:'pre',job_id:'job',answers:readyAnswers(f,{nz_ready:'No - stop and contact the supervisor'})});
 assert.equal(result.status,200);assert.equal(result.body.submission.safe_to_start,false);
 assert.equal((await f.invoke('timeEntryCommand',{action:'clock_in',job_id:'job'})).status,409);
});
test('yesterday reuse requires no-new-hazards confirmation and fresh acknowledgement', async()=>{
 const f=prestartFixture();const form=f.load('base44/shared/nzSafety.ts').nzSafetyForm(f.data.FormTemplate[0]);
 const previousDate=new Date(Date.now()-86400000).toISOString();
 f.data.FormSubmission=[{id:'yesterday',organization_id:'a',employee_email:'worker@a.test',form_template_id:'pre',job_id:'job',submitted_at:previousDate,answers:readyAnswers(f),question_snapshot:form.questions,safe_to_start:true}];
 const saved=await f.invoke('submitForm',{action:'saved_answers',form_template_id:'pre',job_id:'job'});
 assert.equal(saved.body.saved.id,'yesterday');
 assert.ok(!saved.body.saved.answers.some(a=>['nz_acknowledgement','nz_ready','nz_fitness'].includes(a.question_id)));
 const body={form_template_id:'pre',job_id:'job',answers:readyAnswers(f),reused_from_submission_id:'yesterday'};
 assert.equal((await f.invoke('submitForm',body)).status,400);
 const done=await f.invoke('submitForm',{...body,no_new_hazards:true});
 assert.equal(done.status,200);assert.equal(done.body.submission.reused_from_submission_id,'yesterday');
 assert.equal(f.data.FormSubmission.length,2);
});
test('saved answers cannot be reused from another employee, site or older date', async()=>{
 for(const changes of [{employee_email:'other@a.test'},{job_id:'other-job'},{submitted_at:'2020-01-01T00:00:00Z'}]){
 const f=prestartFixture();const form=f.load('base44/shared/nzSafety.ts').nzSafetyForm(f.data.FormTemplate[0]);
 f.data.FormSubmission=[{id:'old',organization_id:'a',employee_email:'worker@a.test',form_template_id:'pre',job_id:'job',submitted_at:new Date(Date.now()-86400000).toISOString(),answers:readyAnswers(f),question_snapshot:form.questions,...changes}];
 const r=await f.invoke('submitForm',{form_template_id:'pre',job_id:'job',answers:readyAnswers(f),reused_from_submission_id:'old',no_new_hazards:true});
 assert.ok([400,403].includes(r.status));
 }
});
test('New Zealand work dates handle midnight and daylight-saving calendar boundaries',()=>{
 const f=fixture();const {workDay,previousDay}=f.load('base44/shared/prestart.ts');
 assert.equal(workDay('2026-12-01T11:30:00Z','Pacific/Auckland'),'2026-12-02');
 assert.equal(previousDay(new Date('2026-09-27T01:00:00Z'),'Pacific/Auckland'),'2026-09-26');
});

