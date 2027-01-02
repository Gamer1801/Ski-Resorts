const assert=require('node:assert/strict'),fs=require('node:fs');
for(const file of ['operations-personnel','operations-attendance','operations-rules','operations-staffing','operations-lifecycle'])require('../js/'+file);
const P=OperationsPersonnel,A=OperationsAttendance,S=OperationsStaffing,L=OperationsLifecycle;
const day='2026-12-24',season={type:'winter',start:'2026-12-01',end:'2027-04-30'},m=A.upgrade(P.initialize(season,day),day,'staffing-fixed-test');
m.attendance.since='2027-01-01';
const items=P.teams.flatMap(t=>t.units.map(name=>({id:name,name,type:'lift',status:name==='Dorfbahn St. Jakob'?'closed':'open',icon_key:'chair4',operating_hours:'08:30–16:30'})));
items.push({id:'belt',name:'Übungshang St. Jakob',type:'offer',status:'open'});
const units=S.planningUnits(items).filter(u=>u.name!=='Förderband St. Jakob'),get=(x,name)=>x.lifts.find(l=>l.name===name);
const coupled=['Kaisersteinbahn I','Kaisersteinbahn II','Jägerwaldbahn','Wettersteinbahn','Spitzalmbahn','Dorfalmbahn','Steinkopfbahn','Dorfbahn St. Jakob'];
for(const u of units){
 const p=L.profile(m,u);assert.equal(p.garage,coupled.includes(u.name),u.name);
 if(p.garage){const min=u.name==='Spitzalmbahn'?25:20;assert.equal(p.loadMinutes,min);assert.equal(p.garageMinutes,min);}
}
const old={...m,lifecycleProfiles:{'Spitzalmbahn':{garage:false,staffRide:false,firstRide:'07:15',loadMinutes:10,garageMinutes:12,transport:'ski'},'Dorfalmbahn':{garage:false,firstRide:'07:20',loadMinutes:10,garageMinutes:29}}};
const oldSpitz=L.profile(old,units.find(u=>u.name==='Spitzalmbahn'));assert.equal(oldSpitz.garage,true);assert.equal(oldSpitz.staffRide,true);assert.equal(oldSpitz.loadMinutes,25);assert.equal(oldSpitz.garageMinutes,25);assert.equal(oldSpitz.transport,'ski');assert.equal(oldSpitz.travelMinutes,1);
assert.equal(L.profile(old,units.find(u=>u.name==='Dorfalmbahn')).garageMinutes,29);
const saved=L.setProfile(old,'Dorfalmbahn',{firstRide:'07:20',loadMinutes:35,garageMinutes:21},items);
assert.equal(saved.lifecycleProfiles.Dorfalmbahn.firstRide,'07:35');assert.equal(saved.lifecycleProfiles.Dorfalmbahn.loadMinutes,35);
assert.ok(L.profile(saved,units.find(u=>u.name==='Spitzalmbahn')).firstRide>saved.lifecycleProfiles.Dorfalmbahn.firstRide);
const at=(minute,model=m,list=items,previous=null)=>L.build(model,{day,minute},list,null,{},previous);
const morning=at(445),ki=get(morning,'Kaisersteinbahn I'),dorf=get(morning,'Dorfalmbahn'),spitz=get(morning,'Spitzalmbahn');
assert.equal(morning.version,8);assert.equal(ki.phase,'staffRide');assert.equal(dorf.phase,'staffRide');assert.equal(spitz.phase,'accessRide');
assert.ok(spitz.firstRide>=dorf.firstRide+dorf.profile.rideMinutes+spitz.profile.travelMinutes+spitz.profile.loadMinutes);
for(const [gate,teams] of [[ki,['kaiser','jaeger','wetter','kaiserboden','mulde','kaiserfels']],[dorf,['dorf','steinalm','spitz','steinkopf','hochkopf','scharten']]]){
 for(const team of teams)assert.ok(gate.riders.some(r=>r.team===team),gate.name+' needs '+team);
 assert.ok(gate.riders.every(r=>!['weltcup','uebung'].includes(r.team)));
}
assert.ok(!ki.riders.some(r=>r.team==='kaiser'&&r.station==='Talstation'));assert.ok(!dorf.riders.some(r=>r.team==='dorf'&&r.station==='Talstation'));
const riders=new Set([...ki.riders,...dorf.riders].map(x=>x.id));assert.equal(riders.size,ki.riders.length+dorf.riders.length);
for(const r of morning.rows.filter(r=>r.kind==='staffRide'))assert.ok(riders.has(r.person.id));
assert.ok(morning.rows.some(r=>r.team==='wetter'&&r.station==='Talstation'&&r.kind==='staffRide'));
assert.ok(morning.rows.some(r=>r.team==='spitz'&&r.station==='Talstation'&&r.kind==='staffRide'));
const arrival=at(460,m,items,morning);assert.ok(arrival.rows.some(r=>r.team==='wetter'&&r.kind==='travel'));assert.ok(at(455,m,items,morning).rows.some(r=>r.team==='spitz'&&r.kind==='travel'));
const loading=at(480,m,items,arrival);assert.equal(get(loading,'Spitzalmbahn').phase,'loading');assert.equal(get(loading,'Wettersteinbahn').phase,'loading');
const own=at(spitz.firstRide,m,items,loading);assert.equal(get(own,'Spitzalmbahn').phase,'staffRide');assert.ok(get(own,'Spitzalmbahn').riders.length);
// All three upper-area crews ride BOTH feeders and only then ski/Skidoo to the target.
const upper=['Schartenlift','Steinkopfbahn','Hochkopflift'];
for(const name of upper){
 const target=get(own,name),trip=target.access;
 assert.equal(trip.via,'Dorfalmbahn → Spitzalmbahn');
 assert.deepEqual(trip.legs.filter(l=>l.kind==='staffRide').map(l=>l.lift),['Dorfalmbahn','Spitzalmbahn']);
 assert.equal(trip.legs[1].transport,'ski');assert.equal(trip.legs[1].end-trip.legs[1].start,1);
 assert.ok(trip.legs[2].start>=trip.legs[1].end);assert.equal(trip.legs[3].start,trip.legs[2].end);
 assert.equal(trip.legs[3].end,trip.arrival);assert.equal(trip.legs[3].lift,name);
 assert.ok(target.steps.some(x=>x.id==='accessWait'));
 const riders2=get(own,'Spitzalmbahn').riders.filter(r=>r.destination===name);
 assert.ok(riders2.length>0,name+' needs second ride');
 assert.ok(riders2.every(r=>dorf.riders.some(d=>d.id===r.id)));
 for(const r of riders2){
  const row=own.rows.find(x=>x.person.id===r.id);
  assert.deepEqual(row.personnelRoute.filter(x=>x.kind==='staffRide').map(x=>x.lift),['Dorfalmbahn','Spitzalmbahn']);
  assert.equal(row.kind,'staffRide');assert.match(row.assignmentLabel,/Spitzalmbahn/);
 }
}
assert.equal(get(own,'Steinkopfbahn').steps.find(x=>x.id==='loading').start>=get(own,'Steinkopfbahn').access.arrival,true);
const delayed=L.setProfile(m,'Dorfalmbahn',{firstRide:'07:40'},items);
assert.ok(L.accessPlan(delayed,units.find(u=>u.name==='Hochkopflift')).arrival>get(own,'Hochkopflift').access.arrival);
const blockedSecond=items.map(x=>x.name==='Spitzalmbahn'?{...x,status:'closed',technical_fault:true}:x);
const badSecond=at(486,m,blockedSecond);
for(const name of upper){assert.equal(get(badSecond,name).accessBlocked,true);assert.equal(get(badSecond,name).phase,'travel');}
assert.ok(!badSecond.rows.some(r=>r.kind==='staffRide'&&r.assignmentLabel?.includes('Spitzalmbahn')));
const up=get(own,'Spitzalmbahn').riders.find(r=>r.station==='Bergstation');assert.ok(up);assert.ok(dorf.riders.some(r=>r.id===up.id));assert.equal(own.rows.find(r=>r.person.id===up.id).personnelRoute.filter(x=>x.kind==='staffRide').length,2);
assert.equal(get(own,'Spitzalmbahn').steps.find(x=>x.id==='loading').end-get(own,'Spitzalmbahn').steps.find(x=>x.id==='loading').start,25);
assert.equal(get(own,'Spitzalmbahn').finish,1025);
assert.equal(spitz.access.transport,'ski');assert.equal(spitz.access.arrival-spitz.access.end,1);assert.equal(spitz.firstRide,486);
const corrected=L.setProfile(old,'Spitzalmbahn',{travelMinutes:15,transport:'skidoo'},items);
assert.equal(corrected.lifecycleProfiles.Spitzalmbahn.travelMinutes,1);assert.equal(corrected.lifecycleProfiles.Spitzalmbahn.transport,'ski');
// The precise crew present at 16:59 continues its garage work at 17:01; at
// 17:05 it is finished. No blanket extension of the rest of the workforce.
const beforeEnd=at(1019,m,items,own),late=at(1021,m,items,beforeEnd),done=at(1025,m,items,late);
const retained=beforeEnd.regularCrew.filter(x=>x.team==='spitz');
assert.equal(retained.length,2);
assert.equal(get(late,'Spitzalmbahn').phase,'garage');assert.equal(get(late,'Spitzalmbahn').warning,'');
for(const c of retained){const r=late.rows.find(x=>x.person.id===c.id);assert.equal(r.kind,'garage');assert.match(r.detail,/Überstunden/);assert.equal(r.station,c.station);assert.equal(done.rows.find(x=>x.person.id===c.id).kind,'off');}
assert.equal(get(done,'Spitzalmbahn').phase,'garaged');
assert.ok(late.rows.filter(r=>r.person.status==='duty'&&!retained.some(c=>c.id===r.person.id)).every(r=>r.kind==='off'));

const blocked=items.map(x=>x.name==='Dorfalmbahn'?{...x,status:'closed',technical_fault:true}:x);
const bad=at(445,m,blocked);assert.equal(get(bad,'Spitzalmbahn').phase,'travel');assert.ok(!bad.rows.some(r=>r.kind==='staffRide'&&r.assignmentLabel?.includes('Dorfalmbahn')));
assert.equal(fs.readFileSync('js/operations-lifecycle.js','utf8'),fs.readFileSync('supabase/functions/operations/operations-lifecycle.js','utf8'));
console.log('Personnel routes: seven coupled lifts, existing profile normalization, save shift, area feeders, two-stage Spitz ride, direct valley teams, fault blocking, server parity');
