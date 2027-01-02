const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const f of ['operations-weather','operations-personnel','operations-attendance','operations-rules','operations-staffing','operations-lifecycle','operations-evening','operations-planner'])require('../js/'+f);
const P=OperationsPersonnel,A=OperationsAttendance,L=OperationsLifecycle,R=OperationsRules,W=OperationsWeather;
const day='2026-12-28',name='Wettersteinbahn';
let model=A.upgrade(P.initialize({type:'winter',start:'2026-12-01',end:'2027-04-30'},day),day,'34l');model.attendance.since='2027-01-01';
const items=[...Object.keys(R.lifts).filter(n=>n!=='Dorfbahn St. Jakob').map(n=>({id:n,name:n,type:'lift',status:'open',operating_hours:'09:00 – 16:30'})),...Object.keys(R.snow).map(k=>({id:k,name:'Piste '+k,type:'piste',status:'open'}))];
const settings={main:true,demand:'high',weekend:true,staffDelaySimulation:false,rescueSimulation:false};
const wx=(m,gust=10)=>({day,hour:Math.floor(m/60),minute:m%60,gust,code:0,visibility:20000,direction:0,snow:200,valleySnow:100,series:[],stepMinutes:15});
const list=(status)=>items.map(x=>x.id===name?{...x,status}:x);
const at=(minute,status='closed',g=10,prior=null)=>L.build(model,{day,minute},list(status),{weather:wx(minute,g),evaluatedAt:day+'T'+L.time(minute)+':00+01:00'},{...settings,personnel:model},prior);
const lift=s=>s.lifts.find(x=>x.name===name),order=(minute,type)=>model=L.setLiftOrder(model,{day,minute},name,type,items);
let snap=at(600,'open');
assert.equal(lift(snap).phase,'operation');assert.ok(L.neededStations(snap,name).every(s=>s.complete));
order(601,'standby');
snap=at(601,'open',10,snap);assert.equal(lift(snap).phase,'check');assert.match(lift(snap).reason,/Öffnungsstatus/);
const rec=R.dayRecommendations(list('open'),wx(601),{...settings,personnel:model,_liveSnapshot:snap}).find(x=>x.id===name);assert.equal(rec.to,'closed');
snap=at(602,'closed',10,snap);assert.equal(lift(snap).phase,'clearing',lift(snap).reason);
snap=at(614,'closed',10,snap);assert.equal(lift(snap).phase,'garage',lift(snap).reason);
snap=at(633,'closed',10,snap);assert.equal(lift(snap).phase,'weatherGaraged');
snap=at(635,'closed',10,snap);assert.equal(lift(snap).phase,'weatherGaraged','no automatic reload while manual standby active');
order(636,'start');
snap=at(636,'closed',150,snap);assert.equal(lift(snap).phase,'check');assert.match(lift(snap).reason,/Wetter|Personal/);
snap=at(637,'closed',10,snap);assert.equal(lift(snap).phase,'loading',lift(snap).reason);
const start=lift(snap).closure.reloadAt;
snap=at(638,'closed',10,snap);assert.equal(lift(snap).closure.reloadAt,start,'command idempotent');
snap=at(658,'closed',10,snap);assert.equal(lift(snap).phase,'ready',lift(snap).reason);
snap=at(660,'open',10,snap);assert.equal(lift(snap).phase,'operation');
order(661,'auto');snap=at(661,'open',10,snap);assert.equal(lift(snap).manualOrder.type,'auto');assert.equal(lift(snap).phase,'operation');
order(662,'end');snap=at(662,'closed',10,snap);assert.equal(lift(snap).phase,'clearing',lift(snap).reason);
snap=at(693,'closed',10,snap);assert.equal(lift(snap).phase,'garaged');assert.ok(lift(snap).closure.terminal);
snap=at(850,'closed',10,snap);assert.equal(lift(snap).phase,'garaged','end remains terminal');
order(851,'start');snap=at(851,'closed',10,snap);assert.equal(lift(snap).phase,'check','no instantaneous restart from released crew');
snap=at(852,'closed',10,snap);assert.ok(['check','loading'].includes(lift(snap).phase));
assert.equal(L.liftOrder(model,{day:'2026-12-29',minute:600},name),null);
// Explicit global duty end: no movement, even if a command is issued.
model=L.setDutyEnd(model,{day,minute:853},true);
snap=at(853,'closed',10,snap);assert.ok(['check','endWaiting'].includes(lift(snap).phase));assert.match(lift(snap).reason,/Dienstende/);
assert.ok(snap.logEvents.some(x=>x.key.startsWith('anlagenauftrag-')));
console.log('Manual commands: delayed public closure, parking, standby, safe start, end, reset, no movement without staff.');

// All existing route requirements remain intact; each direction is independent.
for(const closed of [[name],[name,'Spitzalmbahn'],[name,'Steinalmlift']]){
 const locked=Object.fromEntries(closed.map(n=>[n,true]));
 const rows=items.map(x=>locked[x.id]?{...x,status:'closed'}:x);
 const result=R.evaluate(rows,wx(650),{...settings,locks:locked});
 assert.deepEqual(result.connections,['closed','open'],closed.join(','));
}
const rows=items.map(x=>[name,'Spitzalmbahn','Steinalmlift'].includes(x.name)?{...x,status:'closed'}:x);
assert.deepEqual(R.evaluate(rows,wx(650),{...settings,locks:{[name]:true,Spitzalmbahn:true,Steinalmlift:true}}).connections,['closed','closed']);
console.log('Connections: only eastbound requires Wettersteinbahn; both westbound alternatives tested.');

const hour=[{t:day+'T10:00',g:52,wind:30,direction:90,code:0},{t:day+'T11:00',g:70,wind:43,direction:180,code:0}];
const series=W.quarterSeries(hour,60);assert.equal(series.length,8);assert.ok(new Set(series.slice(0,4).map(x=>x.g)).size===4);assert.ok(new Set(series.slice(0,4).map(x=>x.wind)).size===4);
assert.deepEqual(W.quarterSeries(series,15),series);
const w={...wx(600),windSlotVersion:2,series,wind:30};
const slot=W.atMinute(w,day,645,{});assert.equal(slot.gust,series[3].g);assert.equal(slot.wind,series[3].wind);assert.equal(slot.direction,90);
assert.equal(W.atMinute(w,day,645,{override:{gust:99,direction:180}}).gust,99);
const src=fs.readFileSync('js/operations.js','utf8'),ctx={settings:{},OperationsWeather,OperationsRules:R,attendanceTime:L.time,attendanceNow:()=>({day,minute:645}),date:()=>day,esc:String,fmtWeather:String,root:{addEventListener(){}},selectedWind:null};
vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('let windChartLift='),src.indexOf("root.addEventListener('change',e=>{if(e.target.dataset?.windLift")),ctx);
const chart=ctx.windChartData(w,name)[43],local=R.wind(name,slot,{});
assert.equal(chart.g,local.gust);assert.equal(chart.speed,local.speed);assert.equal(chart.direction,slot.direction);
assert.match(ctx.windSelectionValue(chart),/Wind /);
vm.runInContext(src.slice(src.indexOf('function overviewClosing('),src.indexOf('function renderOverview(')),ctx);
const l=(phase,terminal=false)=>({phase,hours:{start:510,end:990},closure:{terminal}});
assert.equal(ctx.overviewClosing([l('shutdown',true),l('operation')],840),false);
assert.equal(ctx.overviewClosing([l('shutdown',true),l('weather')],840),false);
assert.equal(ctx.overviewClosing([l('garage',true),l('finished',true)],1000),true);
assert.equal(ctx.overviewClosing([l('garage',true),l('evening')],1100),false);
console.log('Wind: deterministic speed and gust, current slot/diagram equality; greeting remains daytime while another lift operates.');
// Fixed-grip/drag lift: separate shutdown phases, 14:00 terminal standby and a manual restart.
const fixed='Steinalmlift';
model=A.upgrade(P.initialize({type:'winter',start:'2026-12-01',end:'2027-04-30'},day),day,'34l-fixed');model.attendance.since='2027-01-01';
const fixedAt=(minute,status='closed',g=10,prior=null)=>{
 const xx=items.map(x=>x.id===fixed?{...x,status}:x);
 return L.build(model,{day,minute},xx,{weather:wx(minute,g),evaluatedAt:day+'T'+L.time(minute)+':00+01:00'},{...settings,personnel:model},prior);
};
const f=s=>s.lifts.find(x=>x.name===fixed),fixedOrder=(minute,type)=>model=L.setLiftOrder(model,{day,minute},fixed,type,items);
let fixedSnap=fixedAt(810,'open');
assert.equal(f(fixedSnap).phase,'operation');
fixedOrder(811,'standby');fixedSnap=fixedAt(811,'closed',10,fixedSnap);
assert.equal(f(fixedSnap).phase,'shutdown',f(fixedSnap).reason);assert.match(f(fixedSnap).label,/Standby/);
fixedSnap=fixedAt(822,'closed',10,fixedSnap);assert.equal(f(fixedSnap).phase,'weather');assert.match(f(fixedSnap).label,/Standby/);
fixedSnap=fixedAt(840,'closed',10,fixedSnap);assert.equal(f(fixedSnap).phase,'finished');assert.equal(f(fixedSnap).closure.terminal,true);
fixedOrder(841,'start');fixedSnap=fixedAt(841,'closed',10,fixedSnap);
assert.equal(f(fixedSnap).phase,'check');
fixedSnap=fixedAt(842,'closed',10,fixedSnap);assert.equal(f(fixedSnap).phase,'preparation',f(fixedSnap).reason);
fixedSnap=fixedAt(860,'closed',10,fixedSnap);assert.equal(f(fixedSnap).phase,'ready',f(fixedSnap).reason);
// Automatic public opening remains blocked with a manual start order.
const fixedClosed=items.map(x=>x.id===fixed?{...x,status:'closed'}:x);
const auto=R.evaluate(fixedClosed,wx(860),{...settings,mode:'auto',personnel:model,_liveSnapshot:fixedSnap});
assert.notEqual(auto.find(x=>x.id===fixed)?.to,'open');
assert.equal(L.liftOrder(model,{day:'2026-12-29',minute:841},fixed),null);
console.log('Fixed lift: standby shutdown, 14:00 terminal, explicit restart past cutoff, no automatic public opening.');
