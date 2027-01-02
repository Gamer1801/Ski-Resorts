const assert=require('node:assert/strict');
require('../js/operations-personnel.js');const h=globalThis.OperationsPersonnel;
const s={type:'winter',name:'Winter 2026/27',start:'2026-12-01',end:'2027-04-30'};
const m=h.initialize(s,'2026-12-23');
const future={type:'winter',name:'Winter 2027/28',start:'2027-12-01',end:'2028-04-30'};
assert.equal(m.employees.length,104);
assert.equal(new Set(m.employees.map(p=>p.name)).size,104);
assert.equal(new Set(m.employees.map(p=>p.id)).size,104);
const groups=h.teams;
assert.equal(groups.filter(t=>!t.planned&&!t.support).reduce((n,t)=>n+t.minimum,0),39);
assert.equal(h.teamById('weltcup').name,'Weltcup');assert.equal(h.teamById('kaiserfels').planned,false);
const leaders=m.employees.filter(e=>e.role==='leader');
assert.equal(leaders.length,7);
assert.equal(leaders.filter(x=>x.units.length===2).length,5);
assert.equal(leaders.filter(x=>x.units.length===3).length,2);
assert.equal(new Set(leaders.flatMap(x=>x.units)).size,16);
assert.equal(m.employees.filter(e=>e.role==='apprentice').length,8);
assert.equal(m.employees.filter(e=>e.team==='kaiser').length,9);
assert.ok(m.employees.filter(e=>e.role==='machinist'||e.role==='leader').every(p=>p.employment==='permanent'));
assert.ok(m.employees.filter(e=>e.role==='station'&&!e.responsible).every(p=>p.employment==='seasonal'&&p.end===s.end));
for(const p of m.employees){
 const cycle=Array.from({length:6},(_,i)=>h.duty(m,p,h.nextDay('2026-12-23',i)));
 assert.equal(cycle.filter(x=>x==='duty').length,4,p.name);
 assert.equal(cycle.filter(x=>x==='free').length,2,p.name);
 for(let i=0;i<6;i++)assert.equal(h.duty(m,p,h.nextDay('2026-12-23',i+6)),cycle[i]);
}
for(let i=0;i<12;i++){
 const d=h.nextDay('2026-12-23',i),x=h.summarize(m,d);
 assert.equal(x.regular,89);assert.equal(x.stationRegular,65);assert.equal(x.centralDuty,0);assert.equal(x.patrolDuty,16);assert.equal(x.planned,0);assert.equal(x.minimum,39);
 assert.ok(x.duty>=39, 'staggered extra personnel: '+d+' '+x.duty);
 for(const a of x.byTeam){assert.ok(a.duty>=a.team.minimum,a.team.name+' '+d);if(!h.dragTeams.has(a.team.id)&&!a.team.support)assert.ok(a.machinists>=1,a.team.name+' qualified availability');}
 const k=h.rows(m,d).filter(p=>p.team==='kaiser'&&p.status==='duty');
 for(const home of ['Talstation','Mittelstation','Bergstation'])assert.equal(k.filter(p=>p.home===home).length,2);
 for(const home of ['Mittelstation','Bergstation'])assert.ok(k.some(p=>p.home===home&&p.role==='machinist'));
}
assert.equal(m.employees.filter(e=>e.employment==='permanent').length,55);
assert.equal(m.employees.filter(e=>e.employment==='seasonal').length,41);
assert.equal(m.employees.filter(e=>e.leadLift).length,10);
assert.equal(m.employees.filter(e=>e.responsible).length,6);
assert.equal(m.employees.filter(e=>h.isPatrol(e)).length,24);
const apprentices=m.employees.filter(e=>e.role==='apprentice');
assert.ok(apprentices.every(e=>h.assignedTeam(m,e,'2026-12-23')!==h.assignedTeam(m,e,'2027-02-23')));
assert.ok(apprentices.every(e=>!h.teamById(h.assignedTeam(m,e,'2027-02-23')).planned));
assert.throws(()=>h.hireSeason(m,s),/bereits Saisonkräfte/);
assert.throws(()=>h.hireSeason(m,{...s,end:'2027-05-01'}),/bereits Saisonkräfte/);
const next=h.hireSeason(m,future);
assert.equal(m.hirings.length,1);assert.equal(next.hirings.length,2);
assert.equal(h.summarize(m,'2027-05-01').seasonal,0);
assert.equal(h.summarize(next,'2027-12-23').regular,89);
assert.equal(h.rows(next,'2027-12-23').filter(e=>e.employment==='seasonal').every(e=>e.start===future.start),true);
assert.equal(new Set(next.employees.map(p=>p.name)).size,next.employees.length);
assert.deepEqual(next.employees.filter(e=>e.employment!=='seasonal'),m.employees.filter(e=>e.employment!=='seasonal'));
assert.equal(h.summarize(m,'2026-11-30').regular,0);
console.log('Personnel: names, qualifications, 4:2 rotation, minimum coverage, reserve distribution, apprentices, leaders and new seasonal contracts passed');
