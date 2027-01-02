const assert=require('node:assert/strict'),fs=require('node:fs');
for(const f of ['operations-personnel','operations-attendance','operations-rules','operations-staffing','operations-lifecycle'])require('../js/'+f);
const P=OperationsPersonnel,A=OperationsAttendance,L=OperationsLifecycle,S=OperationsStaffing,day='2026-12-24',season={type:'winter',start:'2026-12-01',end:'2027-04-30'};
const m=A.upgrade(P.initialize(season,day),day,'station-live-45min');
m.attendance.since='2027-01-01';
const items=P.teams.flatMap(t=>t.units.map(name=>({id:name,name,type:'lift',status:name==='Dorfbahn St. Jakob'?'closed':'open',operating_hours:'09:00 – 16:00'})));
items.push({id:'belt',name:'Übungshang St. Jakob',type:'offer',status:'open',operating_hours:'09:00 – 16:00'});
const snap=(minute,settings={},list=items,prev=null)=>L.build(m,{day,minute},list,null,settings,prev);
const lift=(s,name)=>s.lifts.find(l=>l.name===name),group=(s,team)=>s.stationGroups.find(g=>g.team===team);
const allMembers=s=>s.stationGroups.flatMap(g=>g.stations.flatMap(st=>st.staff));
let early=snap(450);
assert.equal(early.version,8);
assert.equal(lift(early,'Weltcup').arrival,495);assert.equal(lift(early,'Weltcup').phase,'waiting');
assert.equal(group(early,'weltcup').occupied,0);
assert.ok(group(early,'weltcup').stations.flatMap(s=>s.pending).length===2);
const weltcupTravel=snap(485);
assert.equal(lift(weltcupTravel,'Weltcup').phase,'travel');
assert.ok(weltcupTravel.rows.some(r=>r.team==='weltcup'&&r.station==='Bergstation'&&r.kind==='travel'));
assert.equal(group(weltcupTravel,'weltcup').occupied,0);
const w=snap(495);
assert.equal(lift(w,'Weltcup').phase,'preparation');
assert.equal(lift(w,'Weltcup').readyAt,540);
assert.equal(group(w,'weltcup').occupied,2);
assert.equal(lift(w,'Kaiserfelsbahn').targetArrival,495);
assert.equal(lift(w,'Kaiserfelsbahn').steps.find(x=>x.id==='preparation').start,495);
const special=snap(500,{dayHours:{[day]:{start:'10:00',end:'14:00'}}});
assert.equal(lift(special,'Weltcup').arrival,555);
assert.ok(lift(special,'Kaiserfelsbahn').access.legs.at(-1).start>=lift(special,'Kaiserfelsbahn').access.legs[0].end);
assert.equal(lift(special,'Kaiserfelsbahn').access.arrival,555);
const upper=lift(w,'Hochkopflift');
assert.deepEqual(upper.access.legs.filter(x=>x.kind==='staffRide').map(x=>x.lift),['Dorfalmbahn','Spitzalmbahn']);
assert.ok(upper.access.arrival>=upper.targetArrival);
assert.equal(upper.readyAt,upper.access.arrival+15);
assert.equal(upper.warning,upper.readyAt>upper.hours.start?'Zeitkonflikt im Profil':'');
const changed=items.map(x=>x.name==='Weltcup'?{...x,status:'closed'}:x);
const closedPlan={personnel:S.setPreplan(m,day,{Weltcup:'closed'},day)};
const closed=L.build(closedPlan.personnel,{day,minute:495},changed,null,closedPlan,null);
assert.equal(lift(closed,'Weltcup').phase,'off');assert.equal(group(closed,'weltcup').required,0);assert.equal(group(closed,'weltcup').occupied,0);
// Actual midday assignments, not original staffing labels: substitutes count,
// staff away from their station do not, and apprentices are additional.
let sawRelief=false,sawAway=false,sawAtStationPause=false,sawApprentice=false;
const stationPerson=snap(600).rows.find(r=>r.kind==='station'&&r.person.role!=='apprentice').person;
m.attendance.lunchRequests??={};m.attendance.lunchRequests[day]={[stationPerson.id]:false};
let last=snap(600);
for(const t of [690,700,730,760,790,830,860,900]){
 const s=snap(t,{},items,last);last=s;const members=allMembers(s),byId=new Map(members.map(r=>[r.id,r]));
 assert.equal(byId.size,members.length,'Nobody can be present at two stations simultaneously');
 for(const g of s.stationGroups)for(const st of g.stations){
  assert.equal(st.occupied,st.staff.filter(x=>!x.additional).length);
  assert.equal(st.driveCovered,st.staff.some(x=>x.driveQualified&&!x.additional));
  for(const a of st.away){sawAway=true;assert.ok(!byId.has(a.id));}
 }
 for(const r of s.rows){
  if(r.kind==='relief'){sawRelief=true;const g=group(s,r.team),st=g.stations.find(x=>x.name===r.station);assert.ok(st.staff.some(x=>x.id===r.person.id&&x.kind==='relief'));}
  if(r.kind==='pause'&&r.station&&r.person.role!=='apprentice'&&P.canLiftWork(r.person)){sawAtStationPause=true;assert.ok(byId.has(r.person.id));}
  if(r.kind==='training'&&r.training?.kind==='station'&&byId.has(r.person.id)){sawApprentice=true;assert.equal(byId.get(r.person.id).additional,true);}
  if(['free','sick','vacation','recall','home','off','travel','staffRide','awaiting'].includes(r.kind))assert.ok(!byId.has(r.person.id));
 }
 const mid=group(s,'kaiser').stations.filter(x=>x.name==='Mittelstation');assert.equal(mid.length,1);assert.equal(mid[0].required,2);
}
assert.ok(sawRelief&&sawAway&&sawAtStationPause&&sawApprentice);
assert.ok(snap(1380).stationGroups.every(g=>g.required===0&&g.occupied===0));
for(const file of ['operations-lifecycle.js','operations-staffing.js'])assert.equal(fs.readFileSync('js/'+file,'utf8'),fs.readFileSync('supabase/functions/operations/'+file,'utf8'));
console.log('Live stations: 45 minute arrival, opening overrides, feeder constraints, transit excluded, active relief and on-station meals, apprentices extra, shared middle station, night zero, server parity');
