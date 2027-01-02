const assert=require('node:assert/strict');
require('../js/operations-personnel.js');require('../js/operations-attendance.js');
const P=OperationsPersonnel,A=OperationsAttendance;
const season={type:'winter',name:'Winter 2026/27',start:'2026-12-01',end:'2027-04-30'},today='2026-12-23',current={day:today,minute:1439},settings={demandProfile:{holidays:'2026-12-24 bis 2027-01-06\n2027-02-13 bis 2027-02-21',holidayMode:'off'}};
let m=A.upgrade(P.initialize(season,today),today,'test-stable-seed');
assert.equal(m.employees.length,104);
assert.equal(m.employees.filter(e=>e.gender==='female').length,35);
assert.equal(new Set(m.employees.map(e=>e.name)).size,104);
const legacy=P.initialize(season,today);
for(const [i,p] of legacy.employees.entries()){
 delete p.gender;
 p.name=(i%2===0?P.female[Math.floor(i/2)%P.female.length]:P.male[Math.floor(i/2)%P.male.length])+' Testname'+i;
}
const upgraded=A.upgrade(legacy,today,'test');
assert.equal(upgraded.employees.filter(e=>e.gender==='female').length,35);
for(let i=0;i<legacy.employees.length;i++)for(const key of ['id','team','home','role','phase','employment','start','end'])assert.equal(upgraded.employees[i][key],legacy.employees[i][key]);
assert.deepEqual(A.upgrade(upgraded,today,'new-seed'),upgraded);
assert.equal(A.holidayState(settings,'2026-12-25').blocked,true);
assert.equal(A.holidayState(settings,'2027-01-07').blocked,false);
assert.equal(A.holidayState({demandProfile:{holidays:'wrong'}},today).configured,false);
assert.equal(A.holidayState({},today).configured,false);
for(let i=0;i<12;i++){
 const d=P.nextDay(today,i),plan=A.plan(m,d,{day:today,minute:0},{simulate:false});
 assert.equal(plan.required,39);assert.equal(plan.covered,39);
 assert.equal(new Set(plan.slots.map(s=>s.person.id)).size,39);
 for(const slot of plan.slots){assert.equal(P.duty(m,slot.person,d),'duty');if(slot.drive)assert.equal(slot.person.role,'machinist');assert.ok(!P.teamById(P.assignedTeam(m,slot.person,d))?.planned);assert.ok(P.eligible(slot.person,slot,d));}
 assert.ok(!plan.slots.some(s=>s.person.role==='leader'||s.person.role==='apprentice'&&P.age(s.person,d)<18));
}
const baseline=A.plan(m,today,current,{simulate:false});
const driver=baseline.slots.find(s=>s.drive&&s.team==='kaiser').person;
let sick=A.addSick(m,driver.id,today,P.nextDay(today),660,today);
assert.equal(A.status(sick,driver,today,current,false),'sick');
const replanned=A.plan(sick,today,current,{simulate:false});
assert.ok(!replanned.slots.some(s=>s.person?.id===driver.id));
assert.equal(replanned.covered,39);
assert.ok(replanned.slots.filter(s=>s.drive).every(s=>P.eligible(s.person,s,today)));
assert.throws(()=>A.addSick(sick,driver.id,today,today,660,today),/Bereits eine Krankmeldung/);
let shortage=structuredClone(m);
for(const p of m.employees.filter(e=>e.role==='machinist'&&!P.teamById(e.team).planned))shortage=A.addSick(shortage,p.id,today,today,650,today);
const deficient=A.plan(shortage,today,current,{simulate:false});assert.ok(deficient.missing.length>0);assert.ok(deficient.slots.filter(s=>s.drive).every(s=>!s.person||s.person.role==='leader'&&P.canDrive(s.person,s.team,today)));assert.ok(deficient.slots.some(s=>s.person?.role==='leader'));
const restored=A.cancel(sick,sick.attendance.manualSick[0].id);
assert.equal(A.status(restored,driver,today,current,false),'duty');
const person=m.employees.find(p=>p.role==='station'&&!P.teamById(p.team)?.planned);
assert.throws(()=>A.addLeave(m,settings,person.id,'2026-12-24','2026-12-26',{today}),/Urlaubssperre/);
assert.throws(()=>A.addLeave(m,{},person.id,'2027-01-07','2027-01-09',{today}),/Ferien-/);
let spontaneous;
for(let i=0;i<90&&!spontaneous;i++){
 const d=P.nextDay(today,i);
 for(const e of m.employees){
  const ill=A.illness(m,e,d,{day:d,minute:1439});
  if(ill?.start===d&&ill.minute>=540){spontaneous={e,ill,d};break}
 }
}
assert.ok(spontaneous,'known deterministic spontaneous event');
const {e,ill,d}=spontaneous;
assert.ok(!A.illness(m,e,d,{day:d,minute:ill.minute-1})||A.illness(m,e,d,{day:d,minute:ill.minute-1}).start!==d);
assert.deepEqual(A.illness(JSON.parse(JSON.stringify(m)),e,d,{day:d,minute:1439}),ill);
assert.ok(A.illness(m,e,d,{day:P.nextDay(d,-1),minute:1439})?.start!==d);
const future=A.autoLeave(m,settings,season,today);
assert.ok(future.attendance.leaves.length>60);
for(const l of future.attendance.leaves){assert.ok(!A.holidayState(settings,l.start).blocked);assert.ok(!A.holidayState(settings,l.end).blocked);assert.equal(P.duty(future,future.employees.find(p=>p.id===l.person),l.start),'duty');}
for(const d of new Set(future.attendance.leaves.flatMap(l=>[l.start,l.end]))){assert.equal(A.plan(future,d,{day:today,minute:0},{simulate:false}).missing.length,0);}
assert.ok(future.attendance.vacationRuns.length===1);
assert.ok(A.conflicts(future,{demandProfile:{holidays:future.attendance.leaves[0].start}},today).length>0);
console.log('Attendance: names, stable illness, calendar lock, leave coverage, automatic qualified reallocation and auto vacation passed; '+future.attendance.leaves.length+' vacation blocks');
