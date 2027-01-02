const assert=require('node:assert/strict');
require('../js/operations-personnel.js');require('../js/operations-attendance.js');require('../js/operations-rules.js');require('../js/operations-staffing.js');require('../js/operations-personnel-print.js');
const P=OperationsPersonnel,A=OperationsAttendance,S=OperationsStaffing,R=OperationsPersonnelPrint;
const day='2026-12-23',season={type:'winter',start:'2026-12-01',end:'2027-04-30'};
const m=A.upgrade(P.initialize(season,day),day,'staffing-fixed-test');
const items=P.teams.flatMap(t=>t.units.map(name=>({id:name,type:'lift',name,status:'open',operating_hours:'09:00 – 16:00'})));
items.push({id:'belt',type:'offer',name:'Übungshang St. Jakob',status:'open',operating_hours:'09:00 – 16:00'});
const now={day,minute:600};
let plan=S.deployment(m,day,now,items);
assert.equal(plan.required,39);assert.equal(plan.covered,39);assert.ok(plan.live);
assert.equal(plan.units.find(u=>u.team==='weltcup').name,'Weltcup');
assert.equal(plan.slots.filter(s=>s.team==='weltcup').length,2);
assert.equal(plan.slots.filter(s=>s.team==='kaiserfels').length,2);
assert.ok(plan.slots.find(s=>s.team==='weltcup'&&s.drive).station==='Bergstation');
const close=(name,patch)=>items.map(x=>x.name===name?{...x,status:'closed',...patch}:x);
const manual=S.deployment(m,day,now,close('Weltcup',{}));
assert.equal(manual.required,37);assert.ok(manual.units.some(u=>u.team==='weltcup'&&u.kind==='released'));
assert.ok(!manual.slots.some(s=>s.team==='weltcup'));
const weatherItems=close('Jägerwaldbahn',{operation_notice:{kind:'Windverhältnisse',status:'closed'}});
const report={evaluatedAt:'2026-12-23T13:03:00Z',observations:{'Jägerwaldbahn':[{status:'closed',at:'2026-12-23T08:02:00Z'}]}};
const morning=S.deployment(m,day,now,weatherItems,report);
assert.ok(morning.units.some(u=>u.team==='jaeger'&&u.kind==='weather'));
assert.ok(morning.restricted.includes('jaeger'));assert.ok(!morning.transfers.some(s=>s.person.team==='jaeger'));
const afternoon=S.deployment(m,day,{day,minute:843},weatherItems,report);
assert.ok(afternoon.excluded.includes('jaeger'));assert.ok(!afternoon.slots.some(s=>s.team==='jaeger'||s.person?.team==='jaeger'));assert.ok(afternoon.home.length>0);
const unknown=S.deployment(m,day,{day,minute:843},weatherItems,null);
assert.ok(!unknown.excluded.includes('jaeger'));
const previouslyOpen={...report,observations:{'Jägerwaldbahn':[...report.observations['Jägerwaldbahn'],{status:'open',at:'2026-12-23T09:00:00Z'}]}};
assert.ok(!S.deployment(m,day,{day,minute:843},weatherItems,previouslyOpen).excluded.includes('jaeger'));
const k2close=close('Kaisersteinbahn II',{operation_notice:{kind:'Betriebliche Gründe',status:'closed'}});
assert.equal(S.deployment(m,day,now,k2close).slots.filter(s=>s.team==='kaiser').length,4);
const beltClosed=close('Übungshang St. Jakob',{operation_notice:{kind:'Betriebliche Gründe',status:'closed'}});
assert.equal(S.deployment(m,day,now,beltClosed).slots.filter(s=>s.team==='uebung').length,2);
const liftClosed=close('Übungshanglift',{operation_notice:{kind:'Betriebliche Gründe',status:'closed'}});
assert.equal(S.deployment(m,day,now,liftClosed).slots.filter(s=>s.team==='uebung').length,1);
assert.equal(S.deployment(m,'2026-12-24',now,[]).required,39);
// Force many off-station lunch requests: check coverage, intervals and no double booking.
let lunchModel=structuredClone(m);
for(const s of plan.slots)if(s.person)lunchModel=S.setLunchRequest(lunchModel,day,s.person.id,true);
const lunch=S.lunch(lunchModel,day,plan);
const occupied=new Map(),add=(id,start,end)=>{for(const t of occupied.get(id)||[])assert.ok(end<=t.start||start>=t.end,'Double-booked '+id);occupied.set(id,[...(occupied.get(id)||[]),{start,end}]);};
for(const r of lunch){
 if(r.start===undefined){assert.ok(r.uncovered);continue;}
 assert.equal(r.end-r.start,60);assert.ok(r.start>=690&&r.end<=840);add(r.person.id,r.start,r.end);
 if(r.relief){add(r.relief.id,r.start,r.end);const slot=plan.slots.find(s=>s.person?.id===r.person.id);if(slot.drive)assert.equal(r.relief.role,'machinist');}
 if(r.swap)add(r.swap.relief.id,r.start,r.end);
}
assert.ok(lunch.some(r=>r.relief)); // Extreme requests can still exceed the reserve; never double-book.
for(let d=day;d<=season.end;d=P.nextDay(d)){const pp=S.deployment(m,d,{day:d,minute:1439},[]);assert.equal(pp.missing.length,0,d);assert.ok(S.lunch(m,d,pp).every(r=>r.uncovered||r.end-r.start===60),d);}
// Vacation accounts: duty days only, seasonal contracts get prorated rather than resetting Jan 1.
const permanent=m.employees.find(e=>e.employment==='permanent'&&e.team==='kaiser'),seasonal=m.employees.find(e=>e.employment==='seasonal');
assert.equal(A.leaveAccount(m,permanent,day).budget,24);
const seasonAccount=A.leaveAccount(m,seasonal,day);assert.equal(seasonAccount.start,season.start);assert.equal(seasonAccount.end,season.end);assert.equal(seasonAccount.budget,10);
assert.equal(A.leaveAccount(m,seasonal,'2027-01-01').budget,10);
const settings={demandProfile:{holidays:'2026-12-24 bis 2027-01-06'}};
let vacation=A.autoLeave(m,settings,season,day);
const e=vacation.attendance.leaves[0];const person=vacation.employees.find(p=>p.id===e.person);const account=A.leaveAccount(vacation,person,e.start);assert.equal(account.booked,2);
const budgetZero=A.setAnnualBudget(m,0,day);
assert.throws(()=>A.addLeave(budgetZero,settings,person.id,e.start,e.end,{today:day}),/Resturlaub/);
// Month export: full months, selected group, no lunch substitutions, known illness.
assert.equal(R.monthDays('2027-02').length,28);assert.equal(R.monthDays('2028-02').length,29);assert.equal(R.monthDays('2026-12').length,31);assert.throws(()=>R.monthDays('2026-13'));
const result=R.groups(m,'2026-12','all');assert.equal(result.groups.flatMap(g=>g.rows).length,104);assert.equal(new Set(result.groups.flatMap(g=>g.rows.map(p=>p.id))).size,104);
const pdf=R.html(m,'2026-12','weltcup',now);
assert.match(pdf,/Dezember 2026/);assert.match(pdf,/Weltcup/);assert.match(pdf,/@page\{size:A4 landscape/);assert.match(R.html(m,'2026-12','all',now),/@page\{size:A3 portrait/);assert.ok(!pdf.includes('Kaiserfelsbahn'));assert.ok(!/<td[^>]*>\s*[DFUK]\s*<\/td>/.test(pdf));assert.ok(pdf.includes(R.teamColor('weltcup')));assert.match(pdf,/>31<br>/);
const sick=A.addSick(m,plan.slots[0].person.id,day,day,600,day);
assert.match(R.html(sick,'2026-12','kaiser',now),/class="status-cell sick" title="Krank"/);
const filtered=R.groups(m,'2026-12','dept:seilbahnen');assert.equal(filtered.groups.flatMap(g=>g.rows).length,80);assert.ok(filtered.groups.find(g=>g.id==='kaiser').sections.some(s=>s.title==='Mittelstation'&&s.rows.length===3));
assert.equal(R.groups(m,'2026-12','dept:pistendienst').groups.flatMap(g=>g.rows).length,24);
assert.notEqual(R.teamColor('kaiser'),R.teamColor('jaeger'));assert.equal(R.cellColor('duty',filtered.groups[0]),'#ffffff');assert.equal(R.dateClass('2026-12-25',settings),'holiday');
const emergency=structuredClone(m);for(const e of emergency.employees.filter(e=>P.canLiftWork(e)&&P.duty(emergency,e,day)==='duty'))emergency.attendance.manualSick.push({person:e.id,start:day,end:day});
const recalled=A.plan(emergency,day,now,{firstFreeReserve:true,simulate:false});assert.ok(recalled.recalled.length);for(const s of recalled.recalled)assert.ok(P.firstFree(emergency,s.person,day));assert.equal(A.plan(emergency,day,now,{simulate:false}).recalled.length,0);
console.log('Staffing: new lifts, weather standby, actual status, 39 stations, qualified lunch coverage, accounts and complete monthly print passed.');
