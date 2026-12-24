const assert=require('node:assert/strict');
const fs=require('node:fs');
for(const f of ['operations-personnel','operations-attendance','operations-rules','operations-demand','operations-evening','operations-staffing','operations-lifecycle','operations-personnel-print'])require('../js/'+f);
const P=OperationsPersonnel,A=OperationsAttendance,S=OperationsStaffing,L=OperationsLifecycle,R=OperationsPersonnelPrint;
const day='2026-12-24',season={type:'winter',start:'2026-12-01',end:'2027-04-30'},settings={seasons:[season]},m=A.upgrade(P.initialize(season,day),day,'structure-33');
m.attendance.since='2027-01-01';
const employees=m.employees,students=employees.filter(e=>e.role==='apprentice'),patrol=employees.filter(P.isPatrol);
assert.equal(employees.length,98);assert.equal(employees.filter(e=>e.employment==='permanent').length,49);assert.equal(employees.filter(e=>e.employment==='seasonal').length,41);assert.equal(students.length,8);
assert.equal(employees.filter(e=>e.role==='leader').length,7);assert.equal(employees.filter(e=>e.leadLift).length,9);assert.equal(employees.filter(e=>e.responsible).length,6);
assert.equal(patrol.length,24);assert.equal(patrol.filter(e=>e.employment==='permanent').length,12);assert.ok(patrol.every(e=>e.firstAid));
assert.ok(employees.every(e=>e.team!=='zentrale'));
for(const t of P.dragTeams){const e=employees.filter(e=>e.team===t);assert.equal(e.filter(e=>e.employment==='permanent').length,1);assert.ok(e.every(e=>e.role==='station'));}
const fixed=employees.find(e=>e.qualification==='fixed'),coupled=employees.find(e=>e.qualification==='coupled'),leader=employees.find(e=>e.role==='leader');
assert.equal(P.canDrive(fixed,'kaiser',day),false);assert.equal(P.canDrive(fixed,'weltcup',day),true);assert.equal(P.canDrive(coupled,'weltcup',day),true);assert.equal(P.canDrive(coupled,'kaiser',day),true);assert.equal(P.canDrive(leader,'jaeger',day),true);
const adult={...students[0],birthDate:'2008-12-24',stationTrained:true};
assert.equal(P.canLiftWork(adult,'2026-12-23'),false);assert.equal(P.canLiftWork(adult,day),true);assert.equal(P.canDrive(adult,'kaiser',day),false);
const items=S.planningUnits().filter(u=>u.name!=='Förderband St. Jakob').map(u=>({id:u.name,type:'lift',name:u.name,status:'open',operating_hours:'08:30–16:30'}));
items.push({id:'belt',type:'offer',name:'Übungshang St. Jakob',status:'open'},{id:'p1',type:'piste',name:'Piste 1',status:'closed',map_key:'kaiserstein:piste:1'});
for(let i=0;i<6;i++){
 const d=P.nextDay(day,i),now={day:d,minute:600},plan=S.deployment(m,d,now,items,null,settings,{forecast:true});
 assert.equal(plan.required,35);assert.equal(plan.slots.filter(s=>s.drive).length,9);assert.equal(plan.missing.length,0);
 assert.ok(plan.slots.every(s=>P.eligible(s.person,s,d)));assert.equal(P.summarize(m,d).patrolDuty,16);
 assert.ok(plan.slots.filter(s=>P.dragTeams.has(s.team)).every(s=>!s.drive));
}
// With the own and other machinists sick, the highly qualified leadership can cover, but not without qualification.
let emergency=structuredClone(m);
for(const e of emergency.employees.filter(e=>e.role==='machinist'&&P.duty(emergency,e,day)==='duty'))emergency=A.addSick(emergency,e.id,day,day,500,day);
const deficit=A.plan(emergency,day,{day,minute:600});
assert.ok(deficit.slots.some(s=>s.person?.role==='leader'));assert.ok(deficit.slots.filter(s=>s.drive&&s.person).every(s=>P.canDrive(s.person,s.team,day)));
assert.ok(deficit.missing.length>0,'never fabricate personnel during extreme shortfall');
let task=A.addPatrolJob(m,day,700,'Kaiserstein','support','Talstation');
task=A.addPatrolJob(task,day,700,'Kaiserstein','rescue','Piste 1');
task=A.addPatrolJob(task,day,700,'St. Jakob','secure','Piste 12');
const now={day,minute:720},live=S.livePersonnel(task,now,items,null,settings),jobs=live.patrolWork;
assert.equal(jobs[0].type,'rescue');assert.ok(jobs[0].person);assert.equal(live.rows.find(r=>r.person.id===jobs[0].person).patrolTask.type,'rescue');
assert.ok(live.plan.slots.every(s=>s.person?.id!==jobs[0].person));assert.ok(live.rows.some(r=>r.kind==='patrol'));
const afternoon=A.finishPatrolJob(task,jobs[0].id);assert.ok(!A.patrolJobs(afternoon,day,now).some(j=>j.id===jobs[0].id));
const plan=S.deployment(m,day,now,items,null,settings),lunch=S.lunch(m,day,plan);
for(const r of lunch.filter(x=>x.relief)){assert.equal(r.end-r.start,60);assert.ok(P.eligible(r.relief,{team:r.team,drive:plan.slots.find(s=>s.person?.id===r.person.id)?.drive},day));assert.ok(P.isPatrol(r.relief)||P.isPatrol(r.swap?.relief));assert.equal(A.area(r.swap?.relief?.team||r.relief.team),A.area(r.team));}
assert.ok(!lunch.some(x=>x.relief?.id===jobs[0].person&&live.rows.find(r=>r.person.id===jobs[0].person)?.kind==='relief'));
const start= L.build(m,{day,minute:445},items,null,settings),ki=start.lifts.find(x=>x.name==='Kaisersteinbahn I');
assert.equal(ki.phase,'staffRide');assert.equal(ki.profile.staffCabins,4);assert.equal(ki.profile.garageLocation,'Mittelstation');
assert.ok(ki.steps.find(s=>s.id==='loading').start>=ki.steps.find(s=>s.id==='staffRide').end);
const dorf=start.lifts.find(x=>x.name==='Dorfalmbahn');assert.ok(dorf.steps.find(s=>s.id==='loading').end<=dorf.steps.find(s=>s.id==='staffRide').start);
const sat='2026-12-26',nights=L.plannedEvening(m,sat,now,items,null,settings);
assert.deepEqual(nights.map(n=>n.lift),['Kaisersteinbahn I','Jägerwaldbahn']);const crew=nights.flatMap(n=>n.crew);assert.equal(crew.length,6);assert.ok(crew.every(c=>c.id));assert.equal(new Set(crew.map(c=>c.id)).size,6);
assert.ok(crew.filter(c=>c.drive).every(c=>P.canDrive(employees.find(e=>e.id===c.id),c.team,sat)));
assert.deepEqual(L.plannedEvening(m,sat,now,items,null,{...settings,evening:{kaiserstein:{dates:{[sat]:false}}}}).map(e=>e.lift),['Jägerwaldbahn']);
const closed=S.setSeasonPlan(m,season.start,['Kaisersteinbahn I'],{start:'2026-12-30',end:season.end,pattern:'daily'},settings);
assert.deepEqual(L.plannedEvening(closed,sat,now,items,null,settings).map(e=>e.lift),['Jägerwaldbahn']);
const pdf=R.html(m,'2026-12','all',now,settings,items,null);assert.match(pdf,/Geplante Abenddienste · Nachtski/);assert.match(pdf,/fill="#5639bb"/);assert.match(pdf,/Pisten- und Rettungsdienst/);assert.doesNotMatch(pdf,/<td[^>]*>\s*[DFUK]\s*<\/td>/);
// Emulate the previous 74 lift employees plus 30 central employees (preserve IDs,
// absences, individual season plans and archived records during conversion).
const legacy=structuredClone(m);delete legacy.structureVersion;legacy.employees=legacy.employees.filter(e=>!P.isPatrol(e));
for(let i=0;i<30;i++)legacy.employees.push({id:'MA-'+(200+i),name:'Alt Reserve '+i,role:'machinist',team:'zentrale',department:'verwaltung',employment:'permanent',phase:i%6,start:season.start});
legacy.nextId=230;legacy.staffingPreplans={[day]:{Weltcup:'closed'}};
const migrated=P.restructure(legacy,settings,day);
assert.equal(migrated.employees.length,98);assert.equal(migrated.structureArchive.formerEmployees.length,30);
assert.ok(legacy.employees.filter(e=>e.team!=='zentrale').every(e=>migrated.employees.some(p=>p.id===e.id&&p.name===e.name)));
assert.deepEqual(migrated.attendance,legacy.attendance);assert.deepEqual(migrated.staffingPreplans,legacy.staffingPreplans);assert.deepEqual(P.restructure(migrated,settings,day),migrated);
const next=P.hireSeason(m,{type:'winter',start:'2027-12-01',end:'2028-04-30'});assert.equal(P.rows(next,'2027-12-24').length,98);assert.equal(next.hirings[1].count,41);
for(const f of ['operations-personnel','operations-attendance','operations-staffing','operations-lifecycle','operations-evening'])assert.equal(fs.readFileSync('js/'+f+'.js','utf8'),fs.readFileSync('supabase/functions/operations/'+f+'.js','utf8'));
// A day-only manual end clears every live assignment, never the monthly roster.
const beforeEnd=L.build(task,now,items,null,settings),released=L.setDutyEnd(task,now,true);
assert.deepEqual(released.employees,task.employees);assert.deepEqual(released.attendance,task.attendance);
const ended=L.build(released,{day,minute:721},items,null,settings,beforeEnd);
assert.equal(ended.manualDutyEnd.minute,720);
assert.equal(ended.rows.filter(r=>!['off','free','sick','vacation'].includes(r.kind)).length,0);
assert.ok(ended.rows.every(r=>!r.station&&r.events.length===0&&!r.mealUncovered&&!r.until&&!r.assignmentLabel));
assert.ok(ended.rows.some(r=>r.kind==='off'&&r.detail.includes('12:00')));
assert.ok(ended.rows.some(r=>r.kind==='free'));
assert.ok(ended.stationGroups.every(g=>g.occupied===0));assert.ok(ended.stationGroups.some(g=>g.required>0&&g.needsCheck));
assert.ok(ended.patrolWork.length&&ended.patrolWork.every(j=>j.person===null));
assert.deepEqual(ended.lifts.map(l=>[l.name,l.phase]),L.build(task,{day,minute:721},items,null,settings,beforeEnd).lifts.map(l=>[l.name,l.phase]));
assert.equal(ended.logEvents.filter(e=>e.key==='manuelles-dienstende-720').length,1);
assert.deepEqual(L.setDutyEnd(released,{day,minute:725},true).manualDutyEnd,released.manualDutyEnd);
const resumedModel=L.setDutyEnd(released,{day,minute:722},false),resume=L.build(resumedModel,{day,minute:722},items,null,settings,ended);
assert.equal(resume.manualDutyEnd,null);assert.ok(resume.rows.some(r=>r.kind==='station'||r.kind==='relief'||r.kind==='patrol'));
assert.ok(resume.logEvents.some(e=>e.key==='dienstende-aufgehoben-720'));
const tomorrow=L.build(released,{day:P.nextDay(day),minute:730},items,null,settings,ended);
assert.equal(tomorrow.manualDutyEnd,null);assert.ok(tomorrow.rows.some(r=>r.kind==='station'||r.kind==='patrol'));
assert.deepEqual(R.groups(released,'2026-12','all'),R.groups(task,'2026-12','all'));
const nightAt={day:sat,minute:1150},nightOpen=items.map(i=>({...i,night_enabled:i.name==='Kaisersteinbahn I'||i.name==='Jägerwaldbahn'}));
const nightEnd=L.build(L.setDutyEnd(m,nightAt,true),nightAt,nightOpen,null,settings);
assert.ok(nightEnd.rows.every(r=>['off','free','sick','vacation'].includes(r.kind)));assert.ok(nightEnd.eveningStaff.every(c=>c.id===null));assert.equal(nightEnd.regularCrew.length,0);
assert.match(fs.readFileSync('css/operations.css','utf8'),/data-live-kind="patrol"[^}]*#f4bd45/);
console.log('3.3: 98 staff, qualifications, six permanent drag staff, age boundaries, emergency leadership fallback, patrol priority, lunch qualification, four-cabin ride, evening dates/print, migration and server parity passed');
