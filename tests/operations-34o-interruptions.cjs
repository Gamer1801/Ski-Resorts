const assert=require('node:assert/strict'),fs=require('node:fs');
for(const f of ['operations-weather','operations-personnel','operations-attendance','operations-rules','operations-staffing','operations-lifecycle','operations-evening','operations-planner'])require('../js/'+f);
const P=OperationsPersonnel,A=OperationsAttendance,L=OperationsLifecycle,R=OperationsRules,W=OperationsWeather;
const day='2026-12-29',m=A.upgrade(P.initialize({type:'winter',start:'2026-12-01',end:'2027-04-30'},day),day,'34o');m.attendance.since='2027-01-01';
const name='Kaisersteinbahn II';
const items=[...new Set(P.teams.flatMap(t=>t.units))].map(name=>({id:name,name,type:'lift',status:'open',operating_hours:'08:30 – 16:30'})).concat(Object.keys(R.snow).map(name=>({id:name,name,type:'piste',status:'open'})));
const settings={personnel:m,main:true,demand:'high',weekend:true,staffDelaySimulation:false,rescueSimulation:false,altitudeWind:false};
const series=(fn)=>Array.from({length:96},(_,i)=>({t:day+'T'+L.time(i*15),g:fn(i*15),wind:20,direction:90,code:0}));
const weather=(minute,gust,forecast=[])=>({day,hour:Math.floor(minute/60),minute:minute%60,gust,wind:20,code:0,visibility:20000,direction:90,snow:200,valleySnow:100,series:forecast,stepMinutes:15});
const list=status=>items.map(x=>x.id===name?{...x,status}:x);
const at=(minute,status,g,prior=null,forecast=[],s=settings)=>L.build(m,{day,minute},list(status),{weather:weather(minute,g,forecast),evaluatedAt:day+'T'+L.time(minute)+':00+01:00'},s,prior);
const lift=s=>s.lifts.find(x=>x.name===name);
let snap=at(520,'open',40);
let short=series(t=>t<540?62:t===540?56.3:58);
snap=at(530,'preparing',62,snap,short);
assert.equal(lift(snap).phase,'weather');assert.equal(lift(snap).closure.garageRequired,false);
snap=at(540,'preparing',56.3,snap,short);
assert.equal(lift(snap).phase,'ready');assert.equal(lift(snap).closure.garageAt,null);assert.equal(lift(snap).weatherReloads,0);
const w=weather(540,56.3,short);
assert.deepEqual(W.weatherWindow(name,w,settings,540,990),{known:true,viable:true,firstSafe:540,blockedUntil:540,start:540,readyAt:540});
const recs=R.evaluate(list('preparing'),w,{...settings,_liveSnapshot:snap});
const planned=OperationsPlanner.plan({now:{day,hour:9,minute:0,weekday:2},items:list('preparing'),recs:[{id:name,name,from:'preparing',to:'open',reason:'Wetter erlaubt Betrieb'}],settings:{...settings,_liveSnapshot:snap},weather:w,previous:{}});
assert.ok(planned.actions.some(a=>a.id===name&&a.to==='open'),'short interruption should not wait another 15 minutes after readiness');
snap=at(541,'open',56.3,snap,short);assert.equal(lift(snap).phase,'operation');assert.equal(lift(snap).closure,null);
// Forecast not long enough to meet minRun is NOT proof that the next 30 min are blocked.
let choppy=series(t=>t===540?56.3:t<555?62:t%30===0?62:56.3);
snap=at(520,'open',40);
snap=at(530,'closed',62,snap,choppy);assert.equal(lift(snap).closure.garageRequired,false);
snap=at(540,'closed',56.3,snap,choppy);assert.equal(lift(snap).closure.garageRequired,false);
let unknown=series(t=>62).filter(x=>x.t.endsWith('08:45'));
snap=at(520,'open',40);snap=at(530,'closed',62,snap,unknown);assert.equal(lift(snap).closure.garageRequired,false);
snap=at(560,'closed',62,snap,unknown);assert.equal(lift(snap).closure.garageRequired,true);
// A forecast with a continuous confirmed block may initiate preparation for parking,
// but movement is withheld while wind is unsafe.
snap=at(520,'open',40);snap=at(530,'closed',62,snap,series(()=>62));assert.equal(lift(snap).closure.garageRequired,true);assert.equal(lift(snap).closure.garageAt,null);
snap=at(540,'closed',56.3,snap,short);assert.equal(lift(snap).closure.garageRequired,false);assert.equal(lift(snap).phase,'ready');
// A legacy prematurely terminal record recovers without discarding parking progress.
snap=at(520,'open',40);snap=at(530,'closed',62,snap,choppy);Object.assign(lift(snap).closure,{terminal:true,garageRequired:true,terminalReason:null,garageAt:null});
snap=at(540,'closed',56.3,snap,short);assert.equal(lift(snap).closure.terminal,false);assert.equal(lift(snap).phase,'ready');
snap=at(840,'closed',62,snap,series(()=>62));assert.equal(lift(snap).closure.terminal,true);
// A confirmed opening immediately before the cutoff is not a closed lift at 14:00.
snap=at(820,'open',10);snap=at(825,'preparing',62,snap,series(t=>t<840?62:10));
const l=lift(snap);l.closure={...l.closure,garageRequired:false,garageAt:null,finishedAt:null,readyAt:839,terminal:false,waiting:false};
snap=at(840,'open',10,snap,series(()=>10));assert.equal(lift(snap).phase,'operation');assert.equal(lift(snap).closure,null);
assert.equal(W.weatherWindow('Jägerwaldbahn',weather(540,120,series(()=>120)),{...settings,windFactors:{'Jägerwaldbahn':.2}},540,990).viable,false);
// Future hours: one complete actual block, one partial block, hourly fallback elsewhere.
const hourly=Array.from({length:24},(_,i)=>({t:day+'T'+L.time(i*60),g:40,wind:20,code:0,direction:90}));
const actual=series(t=>t>=360&&t<420?30+(t-360)/15:40).filter(x=>x.t.slice(11,13)==='06'||x.t.endsWith('08:15'));
const q=W.quarterSeries(actual,15,hourly);assert.equal(q.length,96);assert.deepEqual(q.slice(24,28).map(x=>x.g),[30,31,32,33]);assert.ok(new Set(q.slice(32,36).map(x=>x.g)).size>1);
const cached=W.normalizeWind({...weather(540,40,series(()=>40)),windSlotVersion:2,series:series(()=>40).map(x=>({...x,simulated:true}))},day);
assert.equal(cached.series.length,96);for(let i=0;i<96;i+=4)assert.ok(new Set(cached.series.slice(i,i+4).map(x=>x.g)).size>1,'hour '+i/4);
assert.ok(W.quarterSeries([{t:day+'T06:00',g:0,wind:0}],15).every(x=>x.g===0&&x.wind===0));
assert.ok(W.quarterSeries([{t:day+'T06:00',g:null,wind:null}],15).every(x=>x.g===null&&x.wind===null));
// Explicit planned break remains independent of the 14:00 weather cutoff.
const pause={id:'pause-1',name,start:850,end:860,garage:false,reason:'Kontrolle (intern)'};
const s={...settings,liftInterruptions:{[day]:[pause]}};
const calm=series(()=>10);
snap=at(845,'open',10,null,calm,s);
const stop=R.evaluate(list('open'),weather(850,10,calm),s).find(x=>x.id===name);
assert.equal(stop.to,'preparing');assert.equal(stop.ruleReason,'Geplante Betriebsunterbrechung');assert.equal(stop.forecastMinute,undefined);
snap=at(850,'preparing',10,snap,calm,s);assert.equal(lift(snap).phase,'weather');assert.equal(lift(snap).closure.planned.id,pause.id);assert.equal(lift(snap).closure.terminal,false);
snap=at(860,'preparing',10,snap,calm,s);assert.equal(lift(snap).phase,'ready');assert.equal(lift(snap).closure.terminal,false);
assert.ok(!R.weatherWindows(list('preparing'),weather(850,10,calm),s).some(x=>x.id===name));
snap=at(861,'open',10,snap,calm,s);assert.equal(lift(snap).phase,'operation');
const sc=R.schedule(list('open'),weather(840,10,calm),s,[]).find(x=>x.id===name);
assert.ok(sc.interruptions.some(x=>x.id===pause.id));assert.ok(!sc.segments.some(x=>x.start<pause.end&&x.end>pause.start));assert.ok(sc.segments.some(x=>x.start>=pause.end));
// A longer planned pause can complete parking and reload without counting as
// a weather reload. Provide a real complete station crew in the prior snapshot.
const long={...pause,id:'pause-2',start:650,end:750,garage:true};
const ls={...settings,liftInterruptions:{[day]:[long]}};
snap=at(645,'open',10,null,calm,ls);
const station=L.neededStations(snap,name);
assert.ok(station.length);
snap=at(650,'preparing',10,snap,calm,ls);
assert.ok(lift(snap).closure.planned);assert.equal(lift(snap).closure.terminal,false);
assert.equal(lift(snap).phase,'clearing');
for(const t of [665,680,720,730,740,750]){snap=at(t,'preparing',10,snap,calm,ls);if(t===680)assert.equal(lift(snap).phase,'weatherGaraged');if(t===730)assert.equal(lift(snap).phase,'loading');}
assert.equal(lift(snap).phase,'ready');
assert.equal(lift(snap).weatherReloads,0);
for(const f of ['operations-weather','operations-rules','operations-staffing','operations-lifecycle','operations-planner'])assert.equal(fs.readFileSync('js/'+f+'.js','utf8'),fs.readFileSync('supabase/functions/operations/'+f+'.js','utf8'));
console.log('3.4o: Kaiserstein II short stoppage, correct thresholds, no early parking, cutoff, old records, forecast completeness, planned pause and public privacy');
