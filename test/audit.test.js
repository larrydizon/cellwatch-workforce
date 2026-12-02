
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

test('clock-in accepts unassigned company jobs, requires selection and rejects other companies',async()=>{
 for(const action of ['clock_in','admin_clock_in']){
  const f=fixture(action==='clock_in'?'worker':'boss',{Job:[{id:'job',organization_id:'a',title:'Install cabling',assigned_workers:['someone-else@a.test'],open_to_all:false}]});
  const result=await f.invoke('timeEntryCommand',{action,employee_email:'worker@a.test',job_id:'job'});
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
