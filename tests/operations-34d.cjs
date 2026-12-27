const assert=require('node:assert/strict'),fs=require('node:fs');
for(const f of ['operations-weather','operations-rules','operations-seasons','operations-demand','operations-priority','operations-planner','operations-evening','operations-personnel','operations-attendance','operations-staffing','operations-clearing','operations-lifecycle'])require('../js/'+f);
const W=OperationsWeather,R=OperationsRules,P=OperationsPersonnel,A=OperationsAttendance,S=OperationsStaffing,C=OperationsClearing,L=OperationsLifecycle;
const day='2026-12-27',season={type:'winter',start:'2026-12-01',end:'2027-04-30'},m=A.upgrade(P.initialize(season,day),day,'34d-test');m.attendance.since='2027-01-01';
const state={main:true,weekend:true,demand:'high',staffDelaySimulation:false,rescueSimulation:false};
const wx=(rate=0)=>({day,hour:10,minute:0,code:71,gust:10,direction:0,visibility:4000,snow:150,valleySnow:100,weatherBands:W.elevations.map(e=>({elevation:e,points:['2026-12-26',day].flatMap(d=>Array.from({length:24},(_,h)=>({t:d+'T'+String(h).padStart(2,'0')+':00',snowfall:typeof rate==='function'?rate(e,h):rate,gust:10,temp:-5,visibility:4000})))})),series:Array.from({length:24},(_,h)=>({t:day+'T'+String(h).padStart(2,'0')+':00',g:10,code:71,direction:0}))});
assert.deepEqual([W.profile('Weltcup').min,W.profile('Weltcup').max],[1752,1980]);
assert.deepEqual([W.profile('Kaiserfelsbahn').min,W.profile('Kaiserfelsbahn').max],[1906,2040]);
assert.equal(W.profile('Weltcup',{weatherProfiles:{Weltcup:{min:1800,max:2200,limit:3}}}).min,1752);
assert.equal(W.profile('Weltcup',{weatherProfiles:{Weltcup:{min:1800,max:2200,stationHeightVersion:2,snowfallProfileVersion:2,talLimit:5}}}).talLimit,5);
for(const n of ['Weltcup','Kaiserfelsbahn']){assert.equal(R.lifts[n],R.lifts.Kaiserbodenlift);assert.ok(R.wind(n,{gust:50,direction:0},{}).factor<R.wind('Kaiserbodenlift',{gust:50,direction:0},{}).factor);for(const v of [.5,2,4,7.99])assert.equal(W.restriction(n,wx(v),{},day,600).bad,false);assert.equal(W.restriction(n,wx(8),{},day,600).bad,true);}
const elevation=W.stationWeather('Kaiserfelsbahn',wx(e=>e<1950?1:7),{},day,600);assert.ok(elevation[0].value<elevation[1].value);
const items=[...Object.keys(R.lifts).map(name=>({id:name,name,type:'lift',status:'open',operating_hours:'09:00 – 16:00'})),{id:'belt',type:'offer',name:'Übungshang St. Jakob',status:'open',operating_hours:'09:00 – 16:00'}];
const manual=items.map(x=>['Weltcup','Kaiserfelsbahn'].includes(x.name)?{...x,status:'closed'}:x);
assert.ok(!R.evaluate(manual,wx(0),state).some(r=>['Weltcup','Kaiserfelsbahn'].includes(r.id)&&r.to==='open'));
assert.ok(R.evaluate(items,wx(9),state).some(r=>r.id==='Weltcup'&&r.to==='closed'));
assert.equal(W.weatherWindow('Weltcup',wx(0),{},600,960).viable,true);
const report={weather:wx(5),evaluatedAt:day+'T09:00:00Z'};
const snap=L.build(m,{day,minute:600},manual,report,state,null);
assert.ok(snap.snowClearing.tasks.some(t=>t.state==='active'));
assert.ok(snap.snowClearing.stations.filter(x=>x.station==='Mittelstation').length===1);
let assigned=snap.snowClearing.tasks.filter(t=>t.person);assert.equal(new Set(assigned.map(t=>t.person)).size,assigned.length);
for(const t of assigned){let r=snap.rows.find(x=>x.person.id===t.person);assert.ok(r);if(t.scope==='station')assert.ok(r.station);else assert.equal(r.kind,'snowWork');}
const again=L.build(m,{day,minute:600},manual,report,state,snap);
assert.deepEqual(again.snowClearing.stations,snap.snowClearing.stations);
const later=L.build(m,{day,minute:630},manual,report,state,again);
assert.ok(later.snowClearing.stations.some(x=>x.lastStation!==null||x.lastOutdoor!==null));
const noWeather=L.build(m,{day,minute:600},manual,null,state,null);assert.ok(noWeather.snowClearing.stations.every(x=>!x.known));assert.equal(noWeather.snowClearing.tasks.length,0);
const p=S.deployment(m,day,{day,minute:600},manual,report,state),meals=S.lunch(m,day,{...p,allowLateLunch:true});assert.ok(meals.some(r=>r.away&&r.relief));assert.ok(meals.filter(r=>r.station!=='Reserve'&&!r.nonStation).every(r=>r.away));
const slots=meals.filter(r=>r.relief),assists=new Map();
for(const r of slots){assert.ok(r.travelStart<=r.start&&r.returnAt>=r.end);assert.equal(r.end-r.start,60);for(const [id,b,e] of [[r.relief.id,r.travelStart,r.returnAt],...(r.swap?[[r.swap.relief.id,r.swap.travelStart,r.swap.returnAt]]:[])]){const list=assists.get(id)||[];assert.ok(list.every(v=>v[1]<=b||e<=v[0]));list.push([b,e]);assists.set(id,list);}}
const delayed=slots.find(r=>r.start-r.travelStart>=5);assert.ok(delayed);
const waitingPlan=meals.map(r=>r===delayed?{...r,requestedAt:r.start-15}:r);
const inTransit=S.livePersonnel(m,{day,minute:delayed.start-1},manual,report,state,[],{minute:delayed.travelStart,lunchPlan:waitingPlan});
const waiting=inTransit.rows.find(r=>r.person.id===delayed.person.id);assert.equal(waiting.kind,'pause');assert.ok(waiting.mealWaiting&&waiting.station);
const unfilled=meals.find(r=>r.away&&r.uncovered);if(unfilled){const s=L.build(m,{day,minute:unfilled.requestedAt},manual,report,state,snap),r=s.rows.find(r=>r.person.id===unfilled.person.id);assert.ok(r.station||r.kind==='pause'&&r.snowTask===undefined||r.kind==='travel');}
for(const f of ['operations-weather','operations-rules','operations-staffing','operations-lifecycle','operations-clearing'])assert.equal(fs.readFileSync('js/'+f+'.js','utf8'),fs.readFileSync('supabase/functions/operations/'+f+'.js','utf8'));
console.log('3.4d: confirmed heights, default snow extreme, independent station input, wind windows, intentionally closed lifts, parallel clearing, shared station, no duplicated assignments, unknown inputs, lunch travel and server parity');
