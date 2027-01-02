(function(g){
'use strict';
// Internal model only; neither starting a lift nor confirming a real machine state.
const P=()=>g.OperationsPersonnel,S=()=>g.OperationsStaffing,R=()=>g.OperationsRules;
const rideNames=new Set(['Kaisersteinbahn I','Dorfalmbahn','Dorfbahn St. Jakob','Spitzalmbahn']);
const coupledNames=new Set(['Kaisersteinbahn I','Kaisersteinbahn II','Jägerwaldbahn','Wettersteinbahn','Dorfalmbahn','Dorfbahn St. Jakob','Spitzalmbahn','Steinkopfbahn']);
const gateways=new Set(['Kaisersteinbahn I','Dorfalmbahn','Dorfbahn St. Jakob']);
const valleyNames=new Set(['Weltcup','Übungshanglift']);
const upperStJakob=new Set(['Schartenlift','Steinkopfbahn','Hochkopflift']);
const phaseLabels={night:'Nachtruhe',off:'Heute außer Betrieb',weather:'Wetterbereitschaft',weatherGaraged:'Garagiert · Wetterbereitschaft',endWaiting:'Betriebsende · Abstellung ausstehend',weatherHome:'Heute wetterbedingt außer Betrieb',check:'Betriebslage prüfen',fault:'Technische Störung',preparation:'Betriebsvorbereitung',accessRide:'Mannschaft auf Personalfahrt',accessWait:'Mannschaft wartet auf Personalfahrt',waitTravel:'Mannschaft wartet auf Weiterfahrt',waiting:'Personalankunft später geplant',travel:'Anfahrt zur Station',loading:'Beschickung läuft',staffRide:'Personalfahrt läuft',ready:'Betriebsbereit / Kontrollen',operation:'In Betrieb',eveningReady:'Vorbereitung Abendbetrieb',evening:'Abendbetrieb',clearing:'Betriebsschluss / Auslauf',garage:'Garagierung läuft',shutdown:'Anlage wird abgestellt',garaged:'Anlage garagiert',finished:'Anlage abgestellt'};
const minute=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):null;
const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const stationLead=45;
const preparationMinutes=p=>p?.preparationMinutes||stationLead;
const arrivalTarget=(h,p)=>Math.max(420,h.start-preparationMinutes(p));
const delayedNames=['Kaiserbodenlift','Muldenlift','Steinalmlift','Hochkopflift','Schartenlift','Übungshanglift'];
const hash=s=>{let h=2166136261;for(const c of s){h=Math.imul(h^c.charCodeAt(0),16777619);}return h>>>0;};
// One deterministically selected day in roughly thirty, not a random event every refresh.
function simulatedDelay(day,name,settings={}){
 if(settings.staffDelaySimulation===false||!P().dayOK(day))return 0;
 const n=hash('Kaiserstein-Anfahrt-v1|'+day);
 if(n%30!==0||name!==delayedNames[Math.floor(n/30)%delayedNames.length])return 0;
 return 10+5*(Math.floor(n/180)%4);
}

const minimumMinutes=name=>name==='Spitzalmbahn'?25:coupledNames.has(name)?20:1;
function routeGateway(u,preferred=false){
 if(preferred&&u.name==='Dorfalmbahn')return 'Dorfbahn St. Jakob';
 if(gateways.has(u.name)||valleyNames.has(u.name))return null;
 return u.area==='St. Jakob'?(preferred?'Dorfbahn St. Jakob':'Dorfalmbahn'):'Kaisersteinbahn I';
}
function defaultProfile(u){
 const rail=coupledNames.has(u.name),ride=rideNames.has(u.name),min=minimumMinutes(u.name);
 const spitz=u.name==='Spitzalmbahn';
 return {preparationMinutes:P().dragTeams.has(u.team)?15:45,garage:rail,staffRide:ride,loadAfterRide:u.name==='Kaisersteinbahn I',staffCabins:u.name==='Kaisersteinbahn I'?4:null,garageLocation:u.name==='Kaisersteinbahn I'?'Mittelstation':null,transport:spitz?'ski':'mixed',travelMinutes:spitz?1:15,firstRide:u.name==='Dorfbahn St. Jakob'?'07:35':gateways.has(u.name)?'07:25':spitz?'08:06':rail?'08:15':'07:15',rideMinutes:10,loadMinutes:rail?min:10,clearMinutes:10,garageMinutes:rail?min:20,shutdownMinutes:10};
}
const fields=[['travelMinutes',1,60],['rideMinutes',1,60],['loadMinutes',1,60],['clearMinutes',0,60],['garageMinutes',1,90],['shutdownMinutes',1,60]];
function basicProfile(model,u){
 const d=defaultProfile(u),x={...d,...model?.lifecycleProfiles?.[u.name],preparationMinutes:d.preparationMinutes,garage:d.garage,staffRide:d.staffRide,loadAfterRide:d.loadAfterRide,staffCabins:d.staffCabins,garageLocation:d.garageLocation};
 // Apply the new minima to old stored profiles without discarding unrelated custom settings.
 for(const [k,a,b] of fields)if(!Number.isInteger(x[k])||x[k]<a||x[k]>b)x[k]=d[k];
 if(!['mixed','skidoo','ski'].includes(x.transport))x.transport=d.transport;
 if(u.name==='Spitzalmbahn'){x.transport='ski';x.travelMinutes=1;}
 if(x.garage){x.loadMinutes=Math.max(x.loadMinutes,minimumMinutes(u.name));x.garageMinutes=Math.max(x.garageMinutes,minimumMinutes(u.name));}
 if(minute(x.firstRide)===null||minute(x.firstRide)<420||minute(x.firstRide)>720)x.firstRide=d.firstRide;
 if(x.garage&&!x.loadAfterRide)x.firstRide=time(Math.max(minute(x.firstRide),420+x.loadMinutes+(u.name==='Dorfbahn St. Jakob'?x.travelMinutes:0)));
 return x;
}
function accessPlan(model,u,p=basicProfile(model,u),hours=null,delay=0,preferred=false){
 const via=routeGateway(u,preferred);if(!via)return null;
 const gateway=S().planningUnits().find(x=>x.name===via),gp=basicProfile(model,gateway);
 const start=minute(gp.firstRide),end=start+gp.rideMinutes;
 const first={kind:'staffRide',lift:via,start,end};
 const h=hours||R().effectiveHours(u.item||{name:u.name,type:'lift'},{},{});
 const finalArrival=last=>Math.max(last+p.travelMinutes,p.garage?0:arrivalTarget(h,p))+delay;
 if(upperStJakob.has(u.name)){
  // Everyone assigned to the upper area uses both feeder rides. The one-minute
  // ski transfer is already the enforced Spitzalmbahn profile; the final
  // approach uses the destination's configurable travel time and transport.
  const spitz=S().planningUnits().find(x=>x.name==='Spitzalmbahn'),sp=profile(model,spitz,preferred);
  const transferEnd=end+sp.travelMinutes,secondStart=minute(sp.firstRide),secondEnd=secondStart+sp.rideMinutes,arrival=finalArrival(secondEnd);
  return {via:via+' → Spitzalmbahn',start,end:secondEnd,arrival,transport:p.transport,legs:[first,
   {kind:'travel',lift:'Spitzalmbahn',start:end,end:transferEnd,transport:'ski'},
   {kind:'staffRide',lift:'Spitzalmbahn',start:secondStart,end:secondEnd},
   {kind:'travel',lift:u.name,start:arrival-p.travelMinutes,end:arrival,transport:p.transport}]};
 }
 const arrival=finalArrival(end);
 return {via,start,end,arrival,transport:p.transport,legs:[first,{kind:'travel',lift:u.name,start:arrival-p.travelMinutes,end:arrival,transport:p.transport}]};
}
function profile(model,u,preferred=false){
 const p=basicProfile(model,u),access=accessPlan(model,u,p,null,0,preferred);
 if(preferred&&u.name==='Dorfalmbahn')p.staffRide=false;
 // A feeder arrives first, then the team reaches the next lift and prepares it.
 if(access&&p.garage)p.firstRide=time(Math.max(u.name==='Spitzalmbahn'&&!model?.lifecycleProfiles?.[u.name]?.firstRide?0:minute(p.firstRide),access.arrival+5+p.loadMinutes));
 return p;
}
function setProfile(model,name,values,items=[]){
 const u=S().planningUnits(items).find(x=>x.name===name&&x.name!=='Förderband St. Jakob');if(!u||!model||!values)throw Error('Anlage fehlt.');
 const base=profile(model,u),next={...base};for(const k of Object.keys(base))if(Object.hasOwn(values,k))next[k]=values[k];
 next.preparationMinutes=base.preparationMinutes;next.staffRide=base.staffRide;next.garage=base.garage;next.loadAfterRide=base.loadAfterRide;next.staffCabins=base.staffCabins;next.garageLocation=base.garageLocation;
 if(name==='Spitzalmbahn'){next.transport='ski';next.travelMinutes=1;}
 if(!['mixed','skidoo','ski'].includes(next.transport)||fields.some(([k,a,b])=>!Number.isInteger(next[k])||next[k]<a||next[k]>b)||minute(next.firstRide)===null||minute(next.firstRide)<420||minute(next.firstRide)>720)throw Error('Ungültige Zeiten: Dienstbeginn frühestens 07:00 Uhr. Bitte gültige Minutenwerte eintragen.');
 // Increasing loading time must not make saving impossible. Move the completion/ride time later instead.
 if(next.garage){next.loadMinutes=Math.max(next.loadMinutes,minimumMinutes(name));next.garageMinutes=Math.max(next.garageMinutes,minimumMinutes(name));if(!next.loadAfterRide)next.firstRide=time(Math.max(minute(next.firstRide),420+next.loadMinutes));}
 const result=JSON.parse(JSON.stringify(model));result.lifecycleProfiles??={};result.lifecycleProfiles[name]=next;
 result.lifecycleProfiles[name]=profile(result,u);
 return result;
}
const localDayFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna'});
function localDay(value){return Number.isFinite(Date.parse(value))?localDayFormatter.format(new Date(value)):'';}
function eveningWindow(name,day,report,settings,previous,current,h,items){
 const id=name==='Kaisersteinbahn I'?'kaiserstein':name==='Jägerwaldbahn'?'jaegerwald':null;if(!id)return null;
 const config=settings.evening?.[id]||{},dateOverride=config.dates?.[day];
 const fresh=localDay(report?.evaluatedAt)===day;
 // Re-evaluate the saved calendar rules against the last weather report, not a stale evening plan.
 const group=fresh&&g.OperationsEvening&&report?.weather?g.OperationsEvening.evaluate({now:{day,hour:Math.floor(current/60),minute:current%60,weekday:new Date(day+'T12:00:00Z').getUTCDay()},items,settings,weather:report.weather}).find(x=>x.id===id):fresh?report?.plan?.evening?.find(x=>x.id===id):null;
 const member=group?.members?.find(x=>x.key===name);
 const planned=dateOverride!==false&&(dateOverride===true||config.mode!=='off')&&group?.eligible&&group.planned!==false&&member?.eligible;
 const start=minute(group?.start),end=minute(group?.end);
 if(planned&&start!==null&&end!==null&&start<end){
  if(previous?.evening?.cancelled&&current>=end)return previous.evening;
  return {start,end};
 }
 // An evening cancellation after the day closure releases the lift immediately, once.
 if(previous?.evening){
  const old=previous.evening;
  if(old.cancelled||current>=old.end&&previous.eveningSeen)return old;
  if(current>=h.end&&current<old.end&&(previous.eveningSeen||current<old.start))return {start:Math.min(old.start,current),end:current,cancelled:true};
 }
 return null;
}
function schedule(p,h,evening,access=null,delay=0){
 const ride=minute(p.firstRide),loadStart=ride-p.loadMinutes,steps=[],target=p.garage?null:arrivalTarget(h,p);
 const add=(id,start,end)=>{if(Number.isFinite(start)&&Number.isFinite(end)&&end>start)steps.push({id,label:phaseLabels[id],start,end});};
 // Fixed-grip chairs use 45 minutes; drag lifts use 15 minutes of preparation.
 // A feeder can run earlier; keep its established rides, delaying the final approach.
 const arrival=access?.arrival??(p.garage?420:Math.max(target,420+p.travelMinutes)+delay);
 if(access){
  add(p.garage?'preparation':'waiting',420,access.start);
  const legs=access.legs||[{kind:'staffRide',start:access.start,end:access.end},{kind:'travel',start:access.end,end:arrival}];
  let prev=access.start;
  for(const leg of legs){add(leg.kind==='staffRide'?'accessWait':'waitTravel',prev,leg.start);add(leg.kind==='staffRide'?'accessRide':'travel',leg.start,leg.end);prev=leg.end;}
 }else if(!p.garage){
  add('waiting',420,arrival-p.travelMinutes);
  add('travel',arrival-p.travelMinutes,arrival);
 }
 const prepEnd=p.garage?(p.loadAfterRide?ride:loadStart):p.staffRide?ride:arrival+preparationMinutes(p);
 add('preparation',arrival,Math.max(arrival,prepEnd));if(p.garage&&!p.loadAfterRide)add('loading',loadStart,ride);if(p.staffRide)add('staffRide',ride,ride+p.rideMinutes);if(p.garage&&p.loadAfterRide)add('loading',ride+p.rideMinutes,ride+p.rideMinutes+p.loadMinutes);
 const readyAt=p.staffRide?ride+p.rideMinutes+(p.loadAfterRide?p.loadMinutes:0):Math.max(arrival,p.garage?ride:prepEnd,420+p.travelMinutes);
 add('ready',readyAt,h.start);add('operation',Math.max(h.start,readyAt),h.end);
 if(evening){add('eveningReady',h.end,Math.min(evening.start,evening.end));if(!evening.cancelled||evening.end>evening.start)add('evening',Math.max(h.end,evening.start),evening.end);}
 const end=evening?Math.max(h.end,evening.end):h.end,clearEnd=end+p.clearMinutes,finish=clearEnd+(p.garage?p.garageMinutes:p.shutdownMinutes);
 add('clearing',end,clearEnd);add(p.garage?'garage':'shutdown',clearEnd,finish);
 return {steps,arrival,target,readyAt,end,finish,conflict:readyAt>h.start||h.end<=h.start||finish>1440};
}
// Resolve the route from the ACTUAL assigned station, not the employee's original team.
// Only assigned mountain personnel travel. Valley feeder staff have to remain at their work station.
function readiness(model,u,h,day,settings={},evening=null,preferred=false){
 const p=profile(model,u,preferred),delay=simulatedDelay(day,u.name,settings),access=accessPlan(model,u,p,h,delay,preferred);
 return {profile:p,delay,access,plan:schedule(p,h,evening,access,delay)};
}
const readinessCache=new WeakMap();
function pendingReadiness(name,w,s){
 if(!s.personnel)return null;
 const n=name==='Übungshang'?'Übungshanglift':name;
 if(['Weltcup','Kaiserfelsbahn'].includes(n))return null;
 const day=R().evaluationDay(w),now=(w.hour??10)*60+(w.minute??0),h=R().effectiveHours(w._readinessItem||{name:n,type:'lift'},w,s);
 let c=readinessCache.get(s.personnel);if(!c){c=new Map();readinessCache.set(s.personnel,c);}
 const preferred=preferDorfbahn(w._readinessItems||[],{'Dorfbahn St. Jakob':S().planMode(s.personnel,day,'Dorfbahn St. Jakob',s)},null);
 const key=[n,day,h.start,h.end,s.staffDelaySimulation===false,preferred].join('|');
 if(!c.has(key)){const u=S().planningUnits().find(x=>x.name===n);if(!u)return null;const r=readiness(s.personnel,u,h,day,s,null,preferred);c.set(key,{readyAt:r.plan.readyAt,delay:r.delay});}
 const r=c.get(key);
 return r.readyAt>h.start&&now<r.readyAt&&now<h.end?r:null;
}
function preferDorfbahn(items,chosen={},report=null,now=null,settings={}){
 const item=items.find(x=>x.type==='lift'&&x.name==='Dorfbahn St. Jakob');
 if(!item||['closed','weather'].includes(chosen['Dorfbahn St. Jakob'])||item.technical_fault)return false;
 return item.status==='open'&&(!now||!['weather','home','released','closing'].includes(S().unitState(item,now,report,settings,{planned:chosen[item.name]||'full'}).kind));
}
function personnelDestination(team,station,units){
 if(team==='uebung'&&station?.includes('Förderband'))return null;
 if(team==='kaiser')return station==='Bergstation'?'Kaisersteinbahn II':'Kaisersteinbahn I';
 return units.find(x=>x.team===team)?.name||null;
}
function personnelJourneys(model,live,units,profiles,accessPlans,hours,delays=new Map()){
 const journeys=new Map(),add=(person,team,station,training=false,drive=false)=>{
  const name=personnelDestination(team,station,units),u=units.find(x=>x.name===name);if(!u)return;
  const p=profiles.get(name),access=accessPlans.get(name),segments=[];
  const ride=(lift,start,end)=>segments.push({kind:'staffRide',lift,start,end});
  if(access&&!(name==='Dorfalmbahn'&&station==='Talstation')){
   segments.push(...access.legs.map(leg=>({...leg})));
   if(name==='Spitzalmbahn'&&station==='Bergstation')ride(name,minute(p.firstRide),minute(p.firstRide)+p.rideMinutes);
  }else if(name==='Dorfbahn St. Jakob'&&station==='Bergstation'&&drive){
   const arrival=minute(p.firstRide)-p.loadMinutes;segments.push({kind:'travel',lift:name,start:arrival-p.travelMinutes,end:arrival,transport:'skidoo'});
  }else if(gateways.has(name)&&station!=='Talstation'){
   ride(name,minute(p.firstRide),minute(p.firstRide)+p.rideMinutes);
  }else if(valleyNames.has(name)&&station==='Bergstation'){
   const arrival=Math.max(arrivalTarget(hours.get(name),p),420+p.travelMinutes)+(delays.get(name)||0);
   segments.push({kind:'travel',lift:name,start:arrival-p.travelMinutes,end:arrival,transport:p.transport});
  }
  if(segments.length)journeys.set(person.id,{id:person.id,name:person.name,station,team,destination:name,training,segments});
 };
 for(const slot of live.plan.slots)if(slot.person&&!slot.recalled)add(slot.person,slot.team,slot.station,false,slot.drive);
 // Apprentices have no independent station slot. In the model they accompany a supervised mountain team.
 for(const r of live.rows)if(r.person.role==='apprentice'&&r.person.status==='duty'&&!journeys.has(r.person.id)&&r.training?.kind==='station'&&!['home','weather','check'].includes(r.kind)){
  add(r.person,r.team,r.station,true);
 }
 // Area reserves attached to working mountain teams can travel with them;
 // the unassigned central reserve, valley teams and released teams stay in the valley.
 for(const r of live.rows)if(r.kind==='reserve'&&r.team!=='zentrale'&&!journeys.has(r.person.id)&&!['weltcup','uebung'].includes(r.team)&&live.plan.slots.some(s=>s.team===r.team&&s.person)){
  const station=['Talstation','Mittelstation','Bergstation'].includes(r.person.home)?r.person.home:'Reserve';
  add(r.person,r.team,station);
 }
 return journeys;
}
const closingPhases=new Set(['operation','clearing','garage','shutdown','endWaiting']);
function assignedLifts(lifts,slot){
 return lifts.filter(l=>l.team===slot.team&&(slot.team!=='kaiser'||(slot.station==='Bergstation'?l.name==='Kaisersteinbahn II':l.name==='Kaisersteinbahn I')));
}
function regularAssignments(live,now,prior){
 if(now.minute>=1020&&prior?.minute>=420&&!prior.manualDutyEnd&&Array.isArray(prior.regularCrew))return prior.regularCrew;
 // After a restart without saved assignments, the roster supplies a planned fallback.
 return live.plan.slots.filter(s=>s.person&&!s.recalled).map(s=>({id:s.person.id,team:s.team,station:s.station,drive:s.drive}));
}
// A shared allocation algorithm for the monthly plan and the current evening.
function assignEvening(lifts,pool,regularCrew,blocked,prior=[],preferred=[],day){
 const used=new Set(),A=g.OperationsAttendance,assignments=[];
 for(const l of lifts){
  const need=l.team==='kaiser'?[{station:'Mittelstation',drive:true},{station:'Mittelstation',drive:false},{station:'Talstation',drive:false},{station:'Talstation',drive:false}]:[{station:'Bergstation',drive:true},{station:'Talstation',drive:false}];
  const eligible=(p,slot)=>!used.has(p.id)&&P().eligible(p,{...slot,team:l.team},day)&&!blocked(p,l);
  for(const [i,slot] of need.entries()){
   const former=prior.find(r=>r.lift===l.name&&r.index===i),planned=preferred.find(r=>r.lift===l.name&&r.index===i);
   const p=pool.find(p=>p.id===former?.id&&eligible(p,slot))||pool.find(p=>p.id===planned?.id&&eligible(p,slot))||pool.filter(p=>eligible(p,slot)).sort((a,b)=>{
    const rank=p=>regularCrew.some(s=>s.id===p.id&&s.team===l.team&&s.station===slot.station)?0:p.team===l.team?1:A.area(p.team)===l.area?2:p.team==='zentrale'?3:4;
    return rank(a)-rank(b)||a.id.localeCompare(b.id);
   })[0];
   if(p)used.add(p.id);
   assignments.push({lift:l.name,team:l.team,station:slot.station,drive:slot.drive,index:i,id:p?.id||null,name:p?.name||'Nicht besetzt',until:l.finish});
  }
 }
 return assignments;
}
// Calendar preview, using the same staff eligibility, stations and finish times as live.
// Never use today's weather to cancel future evenings. Retrospective dates are a
// reconstruction of the roster, not recorded attendance or completed overtime.
function plannedEvening(model,day,now,items=[],report=null,settings={}){
 const E=g.OperationsEvening,A=g.OperationsAttendance;
 if(!E?.calendar||!P().dayOK(day))return [];
 const units=S().planningUnits(items).filter(u=>u.name!=='Förderband St. Jakob');
 const context={day,hour:12,minute:0},chosen=S().plannedUnits(model,day,settings);
 const timing=units.map(u=>{
  const hours=R().effectiveHours(u.item||{name:u.name,type:'lift'},context,settings),p=profile(model,u);
  return {...u,hours,finish:hours.end+p.clearMinutes+(p.garage?p.garageMinutes:p.shutdownMinutes)};
 });
 const nights=[];
 for(const [id,name] of [['kaiserstein','Kaisersteinbahn I'],['jaegerwald','Jägerwaldbahn']]){
  const l=timing.find(u=>u.name===name),cal=E.calendar(id,day,settings);
  if(!l||!cal?.planned||!cal.valid||S().seasonLimit(model,day,name,settings))continue;
  const config=settings.evening?.[id]||{},pisteKeys=id==='kaiserstein'?['3','3a']:['1'];
  if(pisteKeys.every(k=>config.pistes?.[k]===false)||id==='kaiserstein'&&config.pistes?.['3a']===false)continue;
  // A fresh today's evaluation can block an event; otherwise it's a conditional calendar plan.
  const fresh=day===now.day&&localDay(report?.evaluatedAt)===day&&(report?.weather||Array.isArray(report?.plan?.evening));
  const ev=fresh?eveningWindow(name,day,report,settings,null,now.minute,l.hours,items):{start:cal.a,end:cal.b};
  if(!ev||ev.end<=Math.max(l.hours.end,ev.start)||l.hours.end<=l.hours.start)continue;
  const p=profile(model,l),from=Math.min(ev.start,l.hours.end),finish=ev.end+p.clearMinutes+(p.garage?p.garageMinutes:p.shutdownMinutes);
  nights.push({...l,evening:ev,from,finish,id,confirmed:!!fresh});
 }
 if(!nights.length)return [];
 const plan=S().deployment(model,day,now,items,null,settings,{forecast:true});
 const regularCrew=plan.slots.filter(s=>s.person&&!s.recalled).map(s=>({id:s.person.id,team:s.team,station:s.station,drive:s.drive}));
 const pool=P().rows(model,day,{getStatus:(m,p,d)=>A.status(m,p,d,now)}).filter(p=>p.status==='duty'&&P().canLiftWork(p,day)&&p.role!=='leader'&&!P().isPatrol(p)&&!P().teamById(p.team)?.planned&&!plan.restricted.includes(p.team)&&!plan.excluded.includes(p.team));
 const blocked=(person,l)=>regularCrew.filter(s=>s.id===person.id).some(s=>assignedLifts(timing,s).some(v=>v.name!==l.name&&chosen[v.name]!=='closed'&&v.finish>l.from));
 const crew=assignEvening(nights,pool,regularCrew,blocked,[],[],day);
 return nights.map(l=>({id:l.id,lift:l.name,day,start:l.evening.start,end:l.evening.end,from:l.from,finish:l.finish,confirmed:l.confirmed,crew:crew.filter(c=>c.lift===l.name)}));
}
function eveningStaff(model,now,lifts,live,prior,regularCrew,items,report,settings){
 const pool=live.rows.filter(r=>r.person.status==='duty'&&P().canLiftWork(r.person,now.day)&&r.person.role!=='leader'&&!P().isPatrol(r.person)&&r.kind!=='home'&&r.kind!=='weather').map(r=>r.person);
 const active=lifts.filter(x=>x.evening&&now.minute>=x.hours.end&&now.minute<x.finish&&['eveningReady','evening','clearing','garage','shutdown'].includes(x.phase));
 if(!active.length)return [];
 const blocked=(p,l)=>{const assigned=regularCrew.find(s=>s.id===p.id);const otherActive=assigned&&assignedLifts(lifts,assigned).some(x=>x.name!==l.name&&(closingPhases.has(x.phase)||x.phase==='evening'));return otherActive||prior?.rows?.some(r=>r.person.id===p.id&&r.kind==='home');};
 const preferred=plannedEvening(model,now.day,now,items,report,settings).flatMap(x=>x.crew);
 return assignEvening(active,pool,regularCrew,blocked,prior?.eveningStaff||[],preferred,now.day);
}
// Station occupancy is derived from the same live assignment rows, not a second roster.
// A learner, absent colleague, proposed recall or person still en route never fills a slot.
function stationOverview(live,lifts,rows,eveningCrew,now){
 const current=now.minute,groups=[],slots=live.plan.slots,states=live.plan.units;
 const active=lift=>lift&&!['night','off','weatherHome','garaged','finished'].includes(lift.phase);
 const forStation=(team,station)=>lifts.filter(l=>l.team===team&&(team!=='kaiser'||station==='Mittelstation'||(station==='Talstation'?l.name==='Kaisersteinbahn I':l.name==='Kaisersteinbahn II')));
 const onStation=new Set(['station','relief','pause','preparation','loading','garage','clearing','shutdown','wrapup','weather','weatherGaraged','endWaiting','evening','training']);
 const statusAllowed=new Set([...onStation,'awaiting','travel','staffRide','check','recall']);
 for(const team of P().teams.filter(t=>!t.support&&!t.planned)){
  const own=lifts.filter(l=>l.team===team.id),stationDefs=team.id==='uebung'?['Talstation','Talstation / Förderband','Bergstation']:team.stations.map(s=>s[0]);
  const stations=stationDefs.map(station=>{
   const linked=forStation(team.id,station),belt=team.id==='uebung'&&station.includes('Förderband');
   const evening=eveningCrew.filter(c=>c.team===team.id&&c.station===station);
   const activeRegular=belt?current>=420&&current<1020&&states.some(x=>x.name==='Förderband St. Jakob'&&!['released','home'].includes(x.kind)):linked.some(l=>active(l)&&!['evening','eveningReady'].includes(l.phase));
   // Evening staffing is a distinct crew. Count regular slots only for stations
   // that have not transitioned to their evening crew.
   const requiredSlots=evening.length?evening:activeRegular?slots.filter(s=>s.team===team.id&&s.station===station):[];
   const required=requiredSlots.length,driveRequired=requiredSlots.some(s=>s.drive);
   const staff=[],pending=[],away=[];
   for(const row of rows){
    if(!statusAllowed.has(row.kind))continue;
    const slot=slots.find(s=>s.person?.id===row.person.id),pausedAway=row.kind==='pause'&&!row.station;
    const actualTeam=pausedAway?slot?.team:row.team,actualStation=pausedAway?slot?.station:row.station;
    if(actualTeam!==team.id||actualStation!==station)continue;
    const apprentice=row.person.role==='apprentice',qualified=P().canLiftWork(row.person,now.day),independent=qualified&&(!!slot||row.kind==='relief'||evening.some(c=>c.id===row.person.id));
    if(row.kind==='training'&&row.training?.kind!=='station')continue;
    if(!qualified&&!apprentice)continue;
    const member={id:row.person.id,name:row.person.name,role:row.person.role,roleLabel:P().roleLabel(row.person),kind:row.kind,label:row.label,until:row.until??null,detail:row.detail||'',additional:apprentice&&!independent,driveQualified:P().canDrive(row.person,team.id,now.day)};
    if(pausedAway){away.push(member);continue;}
    const enRoute=row.personnelRoute?.length&&current<row.personnelRoute.at(-1).end;
    const blocked=linked.some(l=>l.accessBlocked)&&enRoute;
    const notArrived=linked.length&&linked.every(l=>!l.profile.garage&&current<l.arrival)&&!belt;
    const eligible=onStation.has(row.kind)&&row.person.status==='duty'&&!enRoute&&!blocked&&!notArrived&&(!apprentice||independent||row.training?.kind==='station');
    if(eligible)staff.push(member);else pending.push({...member,label:blocked?'Personalzufahrt prüfen':member.label});
   }
   const occupied=staff.filter(r=>!r.additional).length,driveCovered=staff.some(r=>r.driveQualified&&!r.additional);
   const due=required>0&&(evening.length>0||belt&&current>=540||linked.some(l=>current>=l.hours.start||l.phase==='weather'&&current>=l.arrival));
   const complete=occupied>=required&&(!driveRequired||driveCovered);
   return {name:station,required,driveRequired,occupied,driveCovered,due,complete,staff,pending,away};
  });
  const required=stations.reduce((sum,s)=>sum+s.required,0),occupied=stations.reduce((sum,s)=>sum+s.occupied,0),covered=stations.reduce((sum,s)=>sum+Math.min(Math.max(0,s.required-(s.driveRequired&&!s.driveCovered?1:0)),s.occupied),0);
  groups.push({team:team.id,name:team.name,area:g.OperationsAttendance.area(team.id),lifts:own.map(l=>({name:l.name,phase:l.phase,label:l.label})),stations,required,occupied,covered,needsCheck:stations.some(s=>s.due&&!s.complete)});
 }
 return groups;
}
// A confirmed release applies only to the current operational day, not the roster.
function dutyEnd(model,now){
 const end=model?.manualDutyEnd;
 return end?.day===now?.day&&Number.isInteger(end.minute)&&end.minute>=0&&end.minute<1440&&end.minute<=now.minute?end:null;
}
function setDutyEnd(model,now,release){
 if(!model||!P().dayOK(now?.day)||!Number.isInteger(now.minute)||now.minute<0||now.minute>=1440)throw Error('Ungültiger Zeitpunkt für Dienstende.');
 const next={...model};
 if(release){if(!dutyEnd(model,now))next.manualDutyEnd={day:now.day,minute:now.minute};}
 else if(next.manualDutyEnd?.day===now.day)delete next.manualDutyEnd;
 return next;
}
// Dated orders for the internal operating model only. Every new order has a
// revision, so a cron run cannot start the same loading/parking sequence twice.
const orderLabels={standby:'Betriebsunterbrechung / Standby',end:'Betriebsende / Feierabend',start:'Beschicken / Bahn anwerfen',auto:'Zurück zur Automatik'};
function liftOrder(model,now,name){
 const c=model?.liftOrders?.[name];
 return c?.day===now.day&&Object.hasOwn(orderLabels,c.type)&&Number.isInteger(c.minute)&&c.minute<=now.minute?c:null;
}
function setLiftOrder(model,now,name,type,items=[]){
 const u=S().planningUnits(items).find(x=>x.name===name&&x.name!=='Förderband St. Jakob');
 if(!u||!model||!P().dayOK(now.day)||!Number.isInteger(now.minute)||now.minute<420||now.minute>=1440||!Object.hasOwn(orderLabels,type))throw Error('Ungültiger Anlagenauftrag.');
 const prior=model.liftOrders?.[name],revision=(prior?.revision||0)+1;
 const liftOrders=Object.fromEntries(Object.entries(model.liftOrders||{}).filter(([,v])=>v.day===now.day));
 liftOrders[name]={day:now.day,minute:now.minute,type,revision,id:now.day+'-'+now.minute+'-'+revision};
 return {...model,liftOrders};
}
function manualCrewAvailable(u,live,prior,now){
 // Require actual station occupancy in the preceding live snapshot and
 // still-available, qualified people. No invented call-backs from Feierabend.
 const stations=neededStations(prior,u.name);
 if(!stations.length||stations.some(s=>!s.required||!s.complete))return false;
 const roster=new Map(live.rows.map(r=>[r.person.id,r]));
 return stations.every(st=>{
  const members=st.staff.filter(m=>{
   const r=roster.get(m.id);
   return !m.additional&&r?.person.status==='duty'&&P().canLiftWork(r.person,now.day)&&
    (now.minute>=1020?prior.rows?.some(x=>x.person.id===m.id&&x.team===u.team&&x.station===st.name&&!['off','home','free','sick','vacation'].includes(x.kind)):
      r.team===u.team&&r.station===st.name&&!['home','off','travel','awaiting','recall'].includes(r.kind));
  });
  return members.length>=st.required&&(!st.driveRequired||members.some(m=>m.driveQualified));
 });
}
function manualCycle({order,old,p,h,current,unsafe,knownWeather,crew,manualEnd,item,wasLoaded,evening,closure}){
 const o=order,interrupted=old?.manualOrder?.id===o.id&&old.manualOrder.interrupted,requested=interrupted?'standby':o.type,kind=requested==='standby'&&current>=Math.min(840,h.end)||requested==='start'&&current>=h.end?'end':requested;
 if(evening)return null; // Existing evening calendar remains authoritative.
 const same=old?.manualOrder?.id===o.id;
 const c=closure?{...closure}:null;
 const stored=!!(c?.finishedAt!=null&&c.finishedAt<=current&&c.reloadAt==null||['garaged','weatherGaraged','finished','weatherHome','off'].includes(old?.phase));
 const canMove=knownWeather&&!unsafe&&crew&&!manualEnd&&!item?.technical_fault;
 const blockedReason=manualEnd?'Mannschaft hat Dienstende.':!crew?'Vollständige qualifizierte Stationsbesetzung fehlt.':!knownWeather?'Keine aktuelle vollständige Wetterbewertung.':unsafe?'Wetterlage lässt keine Bewegung zu.':item?.technical_fault?'Technische Störung.':'';
 const result=(closure,phase,reason)=>({closure,phase,reason,manualOrder:{...o,effectiveType:kind,...(interrupted?{interrupted:true}:{})}});
 if(kind==='start'){
  let x=same&&c?c:{start:o.minute,terminal:false,weather:false,manual:true,garageRequired:false,garageAt:null,finishedAt:null,reloadAt:null,readyAt:null,hadLoaded:wasLoaded,alreadyStored:stored};
  // Finish an existing parking process before attempting a new loading.
  if(!same&&c?.garageAt!=null&&c.finishedAt>current){
   x={...c,manual:true,terminal:false,weather:false,reloadAt:null,readyAt:null};
  }
  if(x.garageAt!=null&&x.finishedAt>current){
   if(!canMove){x.garageAt=null;x.finishedAt=null;x.garageRequired=true;return result(x,'endWaiting','Abstellung vor neuer Beschickung ausstehend. '+blockedReason);}
   return result(x,p.garage?(current<x.garageAt+p.clearMinutes?'clearing':'garage'):'shutdown','Laufende Abstellung zuerst abschließen.');
  }
  if(x.garageRequired&&x.finishedAt==null){
   if(!canMove)return result(x,'endWaiting','Abstellung vor neuer Beschickung ausstehend. '+blockedReason);
   x.garageAt=current;x.finishedAt=current+(p.garage?p.clearMinutes+p.garageMinutes:p.shutdownMinutes);
   return result(x,p.garage?'clearing':'shutdown','Abstellung vor erneuter Betriebsaufnahme.');
  }
  if(!canMove){
   if(x.reloadAt!=null){
    const terminal=current>=Math.min(840,h.end);
    const parked={start:current,terminal,weather:true,manual:true,garageRequired:true,garageAt:null,finishedAt:null,reloadAt:null,readyAt:null,hadLoaded:true,alreadyStored:false,waiting:true};
    return {closure:parked,phase:terminal?'endWaiting':'weather',reason:'Manuelle Betriebsaufnahme unterbrochen – Abstellung ausstehend. '+blockedReason,manualOrder:{...o,effectiveType:terminal?'end':'standby',interrupted:true}};
   }
   return result(x,'check','Manueller Startauftrag wartet. '+blockedReason);}
  if(x.reloadAt==null){
   const alreadyRunning=!stored&&!c&&old?.phase==='operation';
   x={...x,terminal:false,weather:false,garageRequired:false,garageAt:null,finishedAt:null,reloadAt:current,readyAt:current+(alreadyRunning?0:p.garage?p.loadMinutes:p.preparationMinutes),hadLoaded:true,alreadyStored:false};
  }
  if(current<x.readyAt)return result(x,p.garage?'loading':'preparation','Manuelle Vorbereitung bis '+time(x.readyAt)+' Uhr.');
  const open=item?.status==='open'&&current>=h.start&&current<h.end;
  return result(x,open?'operation':'ready',open?'Tagesbetrieb laut bestätigtem Status.':'Anlage vorbereitet – Freigabe und öffentlichen Status getrennt prüfen.');
 }
 const terminal=kind==='end';
 let x=same&&c&&old.manualOrder.effectiveType===kind?{...c}:{start:o.minute,terminal,weather:!terminal,manual:true,garageRequired:true,garageAt:null,finishedAt:null,reloadAt:null,readyAt:null,hadLoaded:wasLoaded,alreadyStored:stored};
 x.terminal=terminal;x.manual=true;x.weather=!terminal;
 // Keep an already running or finished parking sequence when switching
 // standby to end; a completed storage is never repeated.
 if(!same||old?.manualOrder?.effectiveType!==kind){
  if(c?.garageAt!=null&&c.reloadAt==null){x.garageAt=c.garageAt;x.finishedAt=c.finishedAt;}
  if(stored){x.garageAt??=current;x.finishedAt??=current;x.alreadyStored=true;}
 }
 if(x.finishedAt!=null&&current>=x.finishedAt)return result(x,terminal?(p.garage?'garaged':'finished'):(p.garage?'weatherGaraged':'weather'),terminal?'Manueller Tagesabschluss abgeschlossen.':'Manuelle Betriebsunterbrechung – Mannschaft bleibt in Bereitschaft.');
 if(current>=h.start&&current<h.end&&item?.status==='open'){
  return result(x,'check','Manueller Abstellauftrag – zunächst öffentlichen Öffnungsstatus schließen. Keine Abstellung im Gästebetrieb.');
 }
 if(!canMove){x.garageAt=null;x.finishedAt=null;x.waiting=true;return result(x,terminal?'endWaiting':'weather','Manueller Abstellauftrag wartet. '+blockedReason);}
 if(x.garageAt==null){x.garageAt=current;x.finishedAt=current+(p.garage?p.clearMinutes+p.garageMinutes:p.shutdownMinutes);}
 x.waiting=false;
 return result(x,p.garage?(current<x.garageAt+p.clearMinutes?'clearing':'garage'):'shutdown',terminal?'Manueller Tagesabschluss.':'Manuelle Betriebsunterbrechung – Mannschaft bleibt in Bereitschaft.');
}
// Fictional incident generation is deterministic, opt-out and never sends real alerts.
function simulatedIncidents(model,now,items,settings,prior){
 const day=now.day,t=now.minute,incidents=(prior?.incidents||[]).map(j=>({...j}));
 if(settings.rescueSimulation!==false&&!dutyEnd(model,now)&&t>=540&&t<930&&!incidents.length){
  const n=hash('Kaiserstein-Rettung-v2|'+day),start=540+(Math.floor(n/5)%20)*15;
  if(n%5===0&&t>=start&&t<start+15){
   const open=items.filter(x=>x.type==='piste'&&x.status==='open'&&t<R().effectiveHours(x,{day},settings).end&&S().pisteArea(x));
   if(open.length){const x=open[Math.floor(n/100)%open.length],heli=Math.floor(n/500)%5===0,area=S().pisteArea(x),key=R().pisteKey?.(x)||String(x.name).match(/Piste\s+(\d+[a-z]?)/i)?.[1];
    incidents.push({id:'sim-rescue-'+day,day,start:t,area,type:heli?'helicopter':'rescue',location:x.name,pisteId:x.id,priority:0,automatic:true,label:heli?'Hubschrauberübung':'Erste-Hilfe-Übung',duration:heli?35:20,haltLift:heli?({'1':'Jägerwaldbahn','3':'Kaisersteinbahn I','3a':'Kaisersteinbahn I'}[key]||null):null,done:false});
   }
  }
 }
 for(const j of incidents)if(!j.done&&j.end!=null&&j.end<=t){j.done=true;j.completedAt=j.end;}
 return incidents;
}
function neededStations(snapshot,name){
 const l=snapshot?.lifts?.find(x=>x.name===name||(name==='Übungshang'&&x.name==='Übungshanglift'));
 const g=snapshot?.stationGroups?.find(x=>x.team===l?.team);
 return (g?.stations||[]).filter(st=>!st.name.includes('Förderband')&&(l.team!=='kaiser'||st.name==='Mittelstation'||(l.name==='Kaisersteinbahn I'?st.name==='Talstation':st.name==='Bergstation')));
}
function staffingBlock(snapshot,name){
 const l=snapshot?.lifts?.find(x=>x.name===name||(name==='Übungshang'&&x.name==='Übungshanglift'));
 if(!l)return null;
 if(snapshot.manualDutyEnd||l.closure?.terminal)return 'Dienstende / Betriebsende';
 const st=neededStations(snapshot,name);
 if(st.some(s=>s.due&&!s.complete))return 'Personal / Vorbereitung';
 if(['operation','evening'].includes(l.phase)&&(!st.length||st.some(s=>!s.required||!s.complete)))return 'Personal / Vorbereitung';
 return null;
}
function patrolCycle(model,now,items,live,lifts,rows,prior,report,settings={},incidents=[]){
 const current=now.minute,positions={...(prior?.patrolLocations||{})},oldTasks=prior?.patrolTasks||[],tasks=oldTasks.map(j=>({...j})),byId=new Map(tasks.map(j=>[j.id,j]));
 const enqueue=(id,area,location,label,duration,priority)=>{
  if(!area||byId.has(id))return;const j={id,area,location,label,duration,priority,createdAt:current,automatic:true,type:priority===1?'secure':'control',done:false,person:null};tasks.push(j);byId.set(id,j);
 };
 if(current>=420&&current<1020){
  const avalanche=settings.avalanche||{},level=avalanche.day===now.day&&avalanche.level>0?avalanche.level:(report?.weather?.avalancheReport?.status==='current'?report.weather.avalancheReport.level:0);
  // Exposure is deliberately selected by the administrator, not assumed from the warning.
  if(level>=3)for(const x of items.filter(x=>(avalanche.exposed||[]).includes(x.id))){
   const area=x.type==='piste'?S().pisteArea(x):lifts.find(l=>l.name===x.name)?.area;
   const id='avalanche-'+x.id;enqueue(id,area,x.name,'Lawinensicherung / Freigabekontrolle',25,1);
   if(byId.has(id))Object.assign(byId.get(id),{itemId:x.id,action:'avalanche'});
  }
  for(const j of incidents.filter(j=>j.type==='helicopter'&&j.done)){
   const id='incident-release-'+j.id;enqueue(id,j.area,j.location,'Kontrolle nach Rettungseinsatz',15,1);Object.assign(byId.get(id),{pisteId:j.pisteId,action:'incident-release'});
  }
  for(const l of lifts){
   if(current<l.hours.start&&l.hours.start-current<=60&& !['off','weatherHome','fault','weather','night'].includes(l.phase))enqueue('net-up-'+l.name,l.area,l.name,'Einstiegsnetze aufstellen',l.profile.garage?20:10,2);
   if(['clearing','garage','shutdown','garaged','finished'].includes(l.phase)&&l.seenOpen&&!l.evening||l.evening&&current>=l.evening.end&&l.seenOpen)enqueue('net-down-'+l.name,l.area,l.name,'Einstiegsnetze abbauen',l.profile.garage?15:10,2);
  }
  for(const x of items.filter(x=>x.type==='piste')){
   const area=S().pisteArea(x);if(!area)continue;
   const old=prior?.pisteStatuses?.[x.id],h=R().effectiveHours(x,{day:now.day},{}),transition=old!==undefined&&old!==x.status;
   if(x.status==='closed'&&(transition||current>=480&&!tasks.some(j=>j.pisteId===x.id&&j.action==='secure'))){
    const id='secure-'+x.id+'-'+(transition?current:'morning');enqueue(id,area,x.name,'Sperre und Netze kontrollieren / aufstellen',15,1);Object.assign(byId.get(id),{pisteId:x.id,action:'secure',transition:transition&&old==='open'});
   }
   const secure=tasks.filter(j=>j.pisteId===x.id&&j.action==='secure'&&j.transition).at(-1);
   const recommended=(report?.recs||[]).some(r=>r.id===x.id&&r.decision!=='Ignoriert'&&(r.to==='open'||r.ruleReason==='Pistenkontrolle vor Wiederöffnung'));
   if(x.status!=='open'&&secure?.done&&recommended){const id='release-'+secure.id;enqueue(id,area,x.name,'Freigabekontrolle / Absperrung entfernen',15,1);Object.assign(byId.get(id),{pisteId:x.id,action:'release'});}

   if(x.status==='open'&&transition)enqueue('remove-'+x.id+'-'+current,area,x.name,'Freigabekontrolle / Absperrung entfernen',15,1);
   if(x.status==='open'&&current>=h.start&&current<h.end&&((report?.weather?.code>=71&&report?.weather?.code<=77)||report?.weather?.gust>=65))enqueue('weather-'+x.id+'-'+Math.floor(current/120),area,x.name,'Wetterkontrolle · Markierungen und Netze',12,3);
   if(x.status==='open'&&current<h.start)enqueue('control-'+x.id,area,x.name,'Morgendliche Kontrollfahrt',12,3);
  }
 }
 for(const j of live.patrolWork||[])if(j.person){positions[j.person]={area:j.area,location:j.location,at:current};}
 const pool=rows.filter(r=>r.kind==='patrol'&&!r.patrolTask),available=new Map(pool.map(r=>[r.person.id,r])),used=new Set();
 // Jobs interrupted for relief or rescue are returned to the queue. Completed
 // jobs stay recorded so a refresh cannot recreate them.
 for(const j of tasks.filter(j=>!j.done&&j.person)){
  if(j.end<=current){j.done=true;j.completedAt=j.end;positions[j.person]={area:j.area,location:j.location,at:j.end};continue;}
  if(!available.has(j.person)||j.priority>1&&tasks.some(k=>!k.done&&!k.person&&k.area===j.area&&k.priority<j.priority)){j.remaining=Math.max(1,j.end-current);j.person=null;j.startedAt=null;j.end=null;continue;}used.add(j.person);
 }
 for(const j of tasks.filter(j=>!j.done&&!j.person&&j.priority===4&&current-j.createdAt>=30)){j.done=true;j.cancelled=true;}
 for(const j of tasks.filter(j=>!j.done&&!j.person).sort((a,b)=>a.priority-b.priority||a.createdAt-b.createdAt)){
  if(current<420||current>=1020)break;
  const candidates=pool.filter(r=>!used.has(r.person.id)&&g.OperationsAttendance.area(r.person.team)===j.area);
  const distance=r=>g.OperationsAttendance.patrolDistance(positions[r.person.id]||oldTasks.filter(x=>x.person===r.person.id).at(-1),j);
  const r=candidates.sort((a,b)=>distance(a)-distance(b)||a.person.id.localeCompare(b.person.id))[0];if(!r)continue;
  j.person=r.person.id;j.name=r.person.name;j.startedAt=current;j.travelMinutes=distance(r);j.end=current+(j.remaining??j.duration)+j.travelMinutes;used.add(j.person);
 }
 // Repeated short routine rounds instead of a whole-day fixed assignment.
 const round=Math.floor(current/30);
 for(const r of pool.filter(r=>!used.has(r.person.id)&&current>=420&&current<1020)){
  const area=g.OperationsAttendance.area(r.person.team),locations=items.filter(x=>x.type==='piste'&&S().pisteArea(x)===area&&x.status==='open');
  const index=(hash(r.person.id)+round)%Math.max(1,locations.length),loc=locations[index]?.name||area;
  const id='round-'+r.person.id+'-'+round;enqueue(id,area,loc,['Kontrollfahrt','Markierungen und Schilder prüfen','Schneeräumung / Unterstützung'][round%3],20,4);
  const j=byId.get(id);if(!j.done&&!j.person){j.person=r.person.id;j.name=r.person.name;j.startedAt=current;j.end=Math.min(current+20,(round+1)*30);}
 }
 return {locations:positions,tasks:tasks.slice(-600),active:tasks.filter(j=>!j.done&&current>=420&&current<1020)};
}
function build(model,now,items=[],report=null,settings={},previous=null){
 const {day,minute:current}=now,prior=previous?.day===day&&previous.version===8?previous:null;
 if(report?.weather?.windSlotVersion===2)report={...report,weather:g.OperationsWeather.atMinute(report.weather,day,current,settings)};
 settings={...settings,personnel:model};
 const incidents=simulatedIncidents(model,now,items,settings,prior);
 model={...model,patrolLocations:prior?.patrolLocations||{},patrolDispatch:prior?.patrolWork||[],patrolJobs:[...(model.patrolJobs||[]),...incidents.filter(j=>!j.done)]};
 const live=S().livePersonnel(model,now,items,report,{...settings,_liveSnapshot:prior},prior?.rows||[],prior),context={...report?.weather,day,hour:Math.floor(current/60),minute:current%60};
 const manualEnd=dutyEnd(model,now);
 const chosen=S().plannedUnits(model,day,settings),units=S().planningUnits(items).filter(u=>u.name!=='Förderband St. Jakob');
 const hours=new Map(units.map(u=>[u.name,R().effectiveHours(u.item||{name:u.name,type:'lift'},context,settings)]));
 const delays=new Map(units.map(u=>[u.name,simulatedDelay(day,u.name,settings)]));
 const previousGateway=prior?.day===day&&current>=510?prior?.lifts?.find(l=>l.name==='Dorfalmbahn')?.access?.via:null;
 const preferred=current>=510&&prior?.day===day&&prior?.minute>=455?Boolean(previousGateway==='Dorfbahn St. Jakob'):preferDorfbahn(items,chosen,report,now,settings);
 const profiles=new Map(units.map(u=>[u.name,profile(model,u,preferred)])),accessPlans=new Map(units.map(u=>[u.name,accessPlan(model,u,profiles.get(u.name),hours.get(u.name),delays.get(u.name),preferred)]));
 const journeys=personnelJourneys(model,live,units,profiles,accessPlans,hours,delays);
 const seasons=Array.isArray(settings.seasons)?settings.seasons:[],validSeasons=seasons.filter(s=>P().dayOK(s.start)&&P().dayOK(s.end)&&s.start<=s.end),notWinter=validSeasons.length>0&&!validSeasons.some(s=>s.type==='winter'&&s.start<=day&&day<=s.end);
 const lifts=units.map(u=>{
  const old=prior?.lifts?.find(x=>x.name===u.name),p=profiles.get(u.name),h=hours.get(u.name),ev=eveningWindow(u.name,day,report,settings,old,current,h,items),access=accessPlans.get(u.name),delay=delays.get(u.name)||0,plan=schedule(p,h,ev,access,delay);
  const item=u.item,mode=chosen[u.name]||'full',inHours=current>=h.start&&current<h.end,nightHours=!!ev&&current>=ev.start&&current<ev.end;
  const observed=(report?.observations?.[item?.id]||[]).filter(o=>localDay(o.at)===day||!o.at&&localDay(report?.evaluatedAt)===day);
  const seenOpen=!!old?.seenOpen||observed.some(x=>x.status==='open')||!!(item?.status==='open'&&(current>=h.start));
  const eveningSeen=!!old?.eveningSeen||!!(item?.status==='open'&&nightHours);
  const state=S().unitState(item,now,report,settings,{manual:['Weltcup','Kaiserfelsbahn'].includes(u.name),planned:mode});
  const feederUnavailable=!!access&&access.legs.filter(leg=>leg.kind==='staffRide').some(leg=>{
   const feeder=units.find(v=>v.name===leg.lift),state=feeder&&S().unitState(feeder.item,now,report,settings,{planned:chosen[feeder.name]||'full'});
   return !feeder?.item||feeder.item.technical_fault||['weather','home','released'].includes(state?.kind);
  });
  // Unavailable feeder during the morning uses a simulated ground transfer,
  // never retroactively invalidates a completed morning journey.
  const accessBlocked=feederUnavailable&&current<(access?.arrival||0);
  let closure=old?.closure?{...old.closure}:null;
  if(ev&&current>=h.end&&closure?.manual)closure=null;
  let weatherReloads=old?.weatherReloads??(closure?.weather&&closure.reloadAt!=null&&p.garage?1:0);
  const midDay=current>=h.start&&current<h.end&&!nightHours;
  const localWind=report?.weather&&R().wind(u.name,{...report.weather,day,hour:Math.floor(current/60),minute:current%60},settings);
  const unsafe=!!(settings.extreme||report?.weather?.code>=95||localWind?.bad||g.OperationsWeather?.restriction(u.name,report?.weather,settings,day,current)?.bad);
  const knownWeather=Number.isFinite(localWind?.gust)&&Number.isFinite(localWind?.limit)&&Number.isFinite(report?.weather?.code)&&(report?.weather?.slotKnown!==false||Number.isFinite(settings.override?.gust));
  const wasLoaded=!!(seenOpen||old&&['loading','ready','operation','clearing','garage','endWaiting'].includes(old.phase)||old?.events?.some(e=>['loading','ready','operation','clearing','garage'].includes(e.phase)));
  const cutoff=Math.min(840,h.end),setup=p.garage?p.loadMinutes:p.preparationMinutes;
  const min=settings.minimumRun?.[u.name]??g.OperationsWeather?.minimumRun(u.name)??45;
  const notice=R().activeNotice(item,context),rec=(report?.recs||[]).find(r=>r.id===item?.id&&r.to===item?.status&&r.decision!=='Ignoriert');
  const cause=[notice?.kind,rec?.ruleReason,rec?.reason].filter(Boolean).join(' · ');
  const explicitEnd=mode==='closed'||!!(item&&settings.locks?.[item.id])||/betriebliche gründe|betriebliche vorplanung|geringe nachfrage|betriebsbedingt|abweichende tagesbetriebszeit/i.test(cause);
  const weatherState=unsafe||['weather','home'].includes(state.kind)||state.kind==='closing'&&/Wetter/i.test(state.reason||'')||/wetter|wind|sturm|gewitter|schnee|sicht|vereis/i.test(cause)||!!old?.closure?.weather||!!(old&&['weather','weatherGaraged','endWaiting'].includes(old.phase));
  const nonOpen=item&&['closed','preparing'].includes(item.status);
  const lateUnsafe=unsafe&&current>=h.end&&wasLoaded&&!!old&&!['garaged','finished','weatherHome','off','night'].includes(old.phase)&&!ev;
  const order=liftOrder(model,now,u.name),startCompleted=order?.type==='start'&&old?.manualOrder?.id===order.id&&old.manualOrder.completed,manualActive=order&&!startCompleted&&order.type!=='auto'&&current>=420&&!notWinter&&item&&!(ev&&current>=h.end);
  const scheduled=R().activeInterruption(settings,day,u.name,current);
  let plannedPhase=null;
  // Operations remain at a standstill while the public status is preparing.
  // Planned shutdown/loading have their own clock and never consume the
  // one weather-related reload or trigger the 14:00 weather cutoff.
  const scheduledEligible=!manualActive&&!manualEnd&&!notWinter&&!explicitEnd&&!notice&&!item?.technical_fault&&!nightHours&&midDay&&!closure?.terminal&&(scheduled||closure?.planned)&&seenOpen;
  if(scheduledEligible&&(closure?.planned||!closure)){
   if(!closure?.planned&&item?.status==='open')plannedPhase={phase:'operation',reason:'Geplante Unterbrechung vorgemerkt – öffentliche Statusänderung ausstehend.'};
   if(!closure?.planned&&item?.status!=='open')closure={start:current,planned:{...scheduled},weather:false,terminal:false,garageRequired:!!scheduled.garage,garageAt:null,finishedAt:null,reloadAt:null,readyAt:null,hadLoaded:wasLoaded,waiting:false};
   if(closure?.planned){
    const planned=scheduled?.id===closure.planned.id?scheduled:closure.planned;
    closure.planned={...planned};
    // A deleted/shortened plan may end early; never reverse parking already started.
    const exists=R().interruptions(settings,day,u.name).some(x=>x.id===planned.id),resume=exists?planned.end:Math.min(planned.end,current);
    const safe=knownWeather&&!unsafe&&localWind.gust<localWind.limit-3;
    const crew=manualCrewAvailable(u,live,prior,now);
    if(unsafe&&current>=resume){
     // Weather takeover retains any already parked state, with normal cutoff.
     delete closure.planned;closure.weather=true;closure.readyAt=null;
     if(closure.reloadAt!==null){closure.garageAt=null;closure.finishedAt=null;closure.reloadAt=null;closure.garageRequired=true;}
    }else{
     if(closure.garageRequired&&closure.garageAt===null&&item?.status!=='open'&&knownWeather&&!unsafe&&crew){closure.garageAt=current;closure.finishedAt=current+(p.garage?p.clearMinutes+p.garageMinutes:p.shutdownMinutes);}
     if(closure.garageRequired&&closure.finishedAt!==null&&current<closure.finishedAt){if(unsafe||!knownWeather){closure.garageAt=null;closure.finishedAt=null;}else plannedPhase={phase:p.garage?(current<closure.garageAt+p.clearMinutes?'clearing':'garage'):'shutdown',reason:'Geplante Unterbrechung – Anlage wird abgestellt.'};}
     if(!plannedPhase&&closure.garageRequired){
      if(closure.finishedAt===null)plannedPhase={phase:'weather',reason:'Geplante Unterbrechung – Abstellung wartet auf Wetter und Mannschaft.'};
      else if(closure.reloadAt===null&&current>=Math.max(closure.finishedAt,resume-setup)&&safe&&crew){closure.reloadAt=current;closure.readyAt=Math.max(resume,current+setup);}
      if(closure.reloadAt!==null&&(unsafe||!knownWeather)){closure.reloadAt=null;closure.readyAt=null;closure.garageAt=null;closure.finishedAt=null;plannedPhase={phase:'weather',reason:'Vorbereitung unterbrochen – Abstellung bei geeigneter Wetterlage.'};}
      else if(closure.reloadAt!==null&&current<closure.readyAt)plannedPhase={phase:p.garage?'loading':'preparation',reason:'Geplante Wiederaufnahme – Anlage wird vorbereitet.'};
      else if(closure.readyAt===null&&!plannedPhase)plannedPhase={phase:p.garage?'weatherGaraged':'weather',reason:'Geplante Unterbrechung – Anlage abgestellt, Mannschaft in Bereitschaft.'};
     }else if(!closure.garageRequired)closure.readyAt=safe&&current>=resume?current:null;
     if(!plannedPhase){
      if(current>=resume&&closure.readyAt!==null&&current>=closure.readyAt&&safe){
       if(item?.status==='open'){closure=null;plannedPhase={phase:'operation',reason:'Betrieb nach geplanter Unterbrechung wieder aufgenommen.'};}
       else plannedPhase={phase:'ready',reason:'Geplante Unterbrechung beendet – Freigabe und Stationsbesetzung prüfen.'};
      }else plannedPhase={phase:'weather',reason:'Geplante Unterbrechung – Mannschaft in Bereitschaft.'};
     }
    }
   }
  }else if(closure?.planned&&!manualActive){
   delete closure.planned;closure.terminal=true;closure.terminalReason='regular-end';closure.weather=false;closure.garageRequired=true;closure.readyAt=null;
   if(closure.reloadAt!==null){closure.garageAt=null;closure.finishedAt=null;closure.reloadAt=null;}
  }
  const weatherHold=(weatherState&&(nonOpen||old?.phase==='weather'&&unsafe)||lateUnsafe)&&(current>=h.start||wasLoaded)&&!nightHours;
  // A legacy premature end without an explicit business/manual cause is
  // recoverable before the cutoff. Preserve actual parking progress and the
  // one-weather-reload counter. Never undo confirmed manual/late end decisions.
  if(!manualActive&&closure?.terminal&&!closure.terminalReason&&!closure.manual&&!['end','standby'].includes(old?.manualOrder?.type)&&!explicitEnd&&current<cutoff&&current+setup+min<=h.end&&weatherReloads===0&&nonOpen){
   closure={...closure,terminal:false,weather:true,uncertain:!weatherState,terminalReason:null};
   if(closure.garageAt==null&&current-closure.start<30){closure.garageRequired=false;closure.waiting=false;}
  }
  // An unexplained interruption following an opening is not a terminal day.
  // Retain the crew and distinguish it from an explicit business closure.
  if(!plannedPhase&&!manualActive&&!closure&&item&&!nightHours&&(weatherHold||(nonOpen&&midDay&&seenOpen))){
   const weather=!!weatherHold||!explicitEnd&&midDay;
   const start=weather&&old?.phase==='weather'?old.events?.filter(e=>e.phase==='weather').at(-1)?.minute??current:current;
   const alreadyStored=old?.phase==='garaged'||old?.phase==='weatherGaraged'||old?.phase==='weatherHome'&&!wasLoaded;
   const loaded=p.garage?(wasLoaded&&!alreadyStored):true;
   closure={start,terminal:!weather,terminalReason:weather?null:'business',weather,uncertain:weather&&!weatherState,waiting:false,garageRequired:!weather||p.garage&&!loaded,garageAt:null,finishedAt:null,reloadAt:null,readyAt:null,hadLoaded:wasLoaded,alreadyStored};
   if(weather&&p.garage&&!loaded){closure.garageAt=current;closure.finishedAt=current;}
  }
  if(!plannedPhase&&!manualActive&&closure&&!nightHours){
   if(closure.manual){closure.manual=false;closure.weather=!closure.terminal;if(old?.manualOrder?.type==='start'&&closure.reloadAt!=null&&current>=closure.readyAt&&item?.status==='open')closure=null;}
  }
  if(!plannedPhase&&!manualActive&&closure&&!nightHours){
   if(closure.hadLoaded===undefined)closure.hadLoaded=wasLoaded;
   if(closure.garageRequired===undefined)closure.garageRequired=closure.garageAt!=null||closure.waiting||closure.terminal;
   const weather=closure.weather,canMove=!manualEnd&&!unsafe&&(!weather||knownWeather);
   const stillClosed=item?.status!=='open'||closure.readyAt===null||current<closure.readyAt;
   const openingWeather=canMove&&(!weather||localWind.gust<localWind.limit-3);
   // Cancel an unstarted forecast-driven parking order before calculating
   // the restart window. Otherwise the unnecessary loading time blocks the
   // very recovery that cancelled the order.
   if(weather&&!closure.terminal&&closure.garageRequired&&closure.garageAt===null&&current<closure.start+30&&openingWeather){closure.garageRequired=false;closure.waiting=false;}
   const remainingSetup=closure.reloadAt!=null?Math.max(0,closure.readyAt-current):closure.garageRequired?setup:0;
   const window=weather&&g.OperationsWeather?.weatherWindow(u.name,{...report?.weather,day},settings,current,h.end,remainingSetup);
   // A bad forecast for the minimum run is not an uninterrupted 30-minute
   // wind stop. Only actual elapsed interruption or positive evidence of a
   // continuous restriction until that time may start parking early.
   const deadline=closure.start+30;
   const predictedLong=!openingWeather&&window?.blockedUntil>=deadline;
   if(weather&&closure.reloadAt!=null&&(unsafe||!knownWeather||current>=cutoff&&stillClosed)){
    closure.terminal=current>=cutoff||p.garage&&weatherReloads>=1;
    closure.terminalReason=closure.terminal?(current>=cutoff?'cutoff':'reload-limit'):null;
    closure.garageRequired=true;closure.garageAt=null;closure.finishedAt=null;closure.reloadAt=null;closure.readyAt=null;closure.alreadyStored=false;
   }
   if(weather&&((current>=cutoff&&stillClosed)||current>=h.end||stillClosed&&current+remainingSetup+min>h.end)){
    closure.terminal=true;closure.terminalReason=current>=cutoff?'cutoff':'remaining-time';closure.garageRequired=true;
   }
   if(closure.terminal&&closure.reloadAt!=null){closure.garageRequired=true;closure.garageAt=null;closure.finishedAt=null;closure.reloadAt=null;closure.readyAt=null;closure.alreadyStored=false;}
   if(!weather&&current>=h.end){closure.terminal=true;closure.terminalReason='regular-end';}
   if(weather&&!closure.garageRequired&&(current>=deadline&&stillClosed||predictedLong)){
    closure.garageRequired=true;closure.readyAt=null;
   }
   if(weather&&p.garage&&weatherReloads>=1&&closure.garageRequired&&closure.reloadAt==null){closure.terminal=true;closure.terminalReason='reload-limit';}
   if(closure.garageRequired&&closure.garageAt===null&&canMove&&(nonOpen||current>=h.end)){
    closure.garageAt=current;closure.finishedAt=current+(p.garage?p.clearMinutes+p.garageMinutes:p.shutdownMinutes);closure.waiting=false;
   }
   if(closure.garageAt!==null&&!canMove&&current<closure.finishedAt){closure.garageAt=null;closure.finishedAt=null;closure.waiting=true;}
   closure.waiting=closure.garageRequired&&closure.garageAt===null;
   if(!closure.terminal&&weather){
    if(!closure.garageRequired){
     // Short interruption: no unnecessary unloading or second loading.
     closure.readyAt=openingWeather&&(!window?.known||window.viable&&window.start<=current)?(closure.readyAt??current):null;
    }else if(closure.finishedAt!==null&&current>=closure.finishedAt&&closure.reloadAt==null){
     if(current>=cutoff||current+setup+min>h.end||current+setup>=cutoff||p.garage&&weatherReloads>=1){closure.terminal=true;closure.terminalReason=current+setup>=cutoff?'cutoff':p.garage&&weatherReloads>=1?'reload-limit':'remaining-time';}
     else if(openingWeather&&window?.known&&window.viable&&window.start<=current){
      closure.reloadAt=current;closure.readyAt=current+setup;
      if(p.garage&&closure.hadLoaded)weatherReloads++;
      closure.hadLoaded=true;
     }
    }
   }
   if(!closure.terminal&&item?.status==='open'&&closure.readyAt!==null&&current>=closure.readyAt&&!unsafe)closure=null;
  }
  let phase='check',reason='',manualOrder=startCompleted?{...order,completed:true}:order?.type==='auto'?order:null;
  const manual=manualActive?manualCycle({order,old,p,h,current,unsafe,knownWeather:knownWeather&&localDay(report?.evaluatedAt)===day,crew:manualCrewAvailable(u,live,prior,now),manualEnd,item,wasLoaded,evening:false,closure}):null;
  if(manual){({closure,phase,reason,manualOrder}=manual);
   if(p.garage&&phase==='loading'&&closure.reloadAt!=null&&closure.reloadAt!==old?.closure?.reloadAt&&wasLoaded)weatherReloads++;
  }
  else if(plannedPhase){({phase,reason}=plannedPhase);}
  else if(current<420){phase='night';reason='Vor regulärem Dienstbeginn.';}
  else if(notWinter){phase='off';reason='Kein Winterbetrieb laut Saisonverwaltung.';}
  else if(!item){phase='check';reason='Keine eindeutige Anlage in Supabase.';}
  else if(item.technical_fault){phase='fault';reason='Technische Störung gemeldet.';}
  else if(h.end<=h.start){phase='off';reason='Kein Betriebszeitfenster.';}
  else if(closure&&!nightHours&&(midDay||closure.terminal||closure.weather&&wasLoaded&&current<h.start)){
   if(closure.terminal&&(closure.waiting||closure.garageAt===null)){phase='endWaiting';reason='Tagesbetrieb beendet – '+(p.garage?'Garagierung':'Abstellung')+' ausstehend. Mannschaft bleibt bis zum Abschluss eingeteilt.';}
   else if(closure.waiting||closure.garageAt===null&&closure.readyAt===null){phase='weather';reason=(closure.uncertain?'Betriebsunterbrechung – Grund prüfen. ':'Wetterunterbrechung – ')+(closure.garageRequired?'Abstellung bei geeigneter Wetterlage ausstehend.':'FBM verbleiben höchstens 30 Minuten bis zur vorgesehenen Garagierung.');}
   else if(closure.garageAt!==null&&current<closure.finishedAt){phase=p.garage?(current<closure.garageAt+p.clearMinutes?'clearing':'garage'):'shutdown';reason=closure.terminal?'Tagesabschluss: Anlage wird abgestellt.':'Wetterunterbrechung: Anlage wird abgestellt, Personal bleibt in Bereitschaft.';}
   else if(closure.terminal){phase=p.garage?(closure.hadLoaded||closure.alreadyStored?'garaged':'weatherHome'):'finished';reason='Keine Wiederöffnung im Tagesbetrieb – Tagesabschluss beendet.';}
   else if(closure.reloadAt!==null&&current<closure.readyAt){phase=p.garage?'loading':'preparation';reason='Erneute Vorbereitung nach Unterbrechung; frühestens '+time(closure.readyAt)+' Uhr bereit.';}
   else if(closure.readyAt!==null){phase='ready';reason='Anlage bereit – Freigabe und Stationsbesetzung prüfen.';}
   else {phase=p.garage?'weatherGaraged':'weather';reason='Anlage abgestellt – Mannschaft bleibt für mögliche Wiederaufnahme in Bereitschaft.';}
  }
  else if((state.kind==='weather'||state.kind==='home')&&current<plan.end){phase=current>=cutoff||state.kind==='home'||old?.phase==='weatherHome'?'weatherHome':'weather';reason=phase==='weatherHome'?'Tagesbetrieb beendet.':'Wetterbedingte Bereitschaft.';}
  else if(!seenOpen&&state.kind==='released'&&!(ev&&current>=h.end)){phase='off';reason=state.reason;}
  else if(mode==='closed'&&!seenOpen&&item.status==='closed'&&!(ev&&current>=h.end)){phase='off';reason='Betriebliche Schließung laut Vorplanung.';}
  else if(accessBlocked){phase='travel';reason='Personalfahrt nicht verfügbar – Anfahrt mit Skidoo als Ausweichtransport geplant.';}
  else if(current<h.start||(plan.conflict&&current<plan.readyAt)){const step=plan.steps.find(x=>x.start<=current&&current<x.end);phase=step?.id||'ready';reason=plan.conflict?(delay?'Personalverspätung um '+delay+' Minuten; frühestens '+time(plan.readyAt)+' Uhr betriebsbereit.':'Personalweg und Vorbereitung laut Planung; Betriebszeit und Einsatz prüfen.'):phase==='waiting'?'Stationsdienst beginnt planmäßig ab '+time(plan.arrival)+' Uhr.':phase==='waitTravel'?'Mannschaft wartet auf die geplante Weiterfahrt.':'Unsere Mannschaft bereitet die Anlage vor.';}
  else if(inHours){phase=item.status==='open'?'operation':'check';reason=item.status==='open'?'Öffnungsstatus laut Datenbank.':'Keine Öffnung bestätigt – keine abgeschlossene Personalfahrt ableiten.';}
  else if(ev&&current<ev.start&&current>=h.end){phase='eveningReady';reason='Abendbetrieb laut aktuellem Tagesbericht vorgesehen.';}
  else if(nightHours){phase=item.status==='open'||item.night_enabled?'evening':'check';reason=phase==='evening'?'Abendbetrieb läuft.':'Abendbetrieb noch nicht freigegeben.';}
  else if(current>=plan.end&&(seenOpen||mode==='full'&&current>=plan.finish&&state.kind!=='weather'&&state.kind!=='home'&&state.kind!=='released'&&!['Weltcup','Kaiserfelsbahn'].includes(u.name)&&!observed.some(o=>o.status!=='outside'))){const s=plan.steps.find(x=>x.start<=current&&current<x.end);phase=current>=plan.finish?(p.garage?'garaged':'finished'):s?.id||'check';reason=seenOpen?'Tagesabschluss gemäß Betriebszeiten.':'Tagesabschluss laut Dienst- und Betriebsplan (kein früherer Öffnungsverlauf vorhanden).';}
  else {phase=state.kind==='weather'||state.kind==='home'?'weatherHome':'off';reason=phase==='weatherHome'?'Heute wetterbedingt außer Betrieb.':'Heute kein Betrieb verzeichnet.';}
  const proposedRiders=p.staffRide?[...journeys.values()].filter(j=>j.segments.some(seg=>seg.kind==='staffRide'&&seg.lift===u.name)).map(j=>({id:j.id,name:j.name,station:j.station,destination:j.destination,team:j.team})):[];
  const label=plannedPhase&&closure?.planned?({'weather':'Geplante Betriebsunterbrechung','weatherGaraged':'Garagiert · geplante Unterbrechung','clearing':'Auslauf · geplante Unterbrechung','garage':'Garagierung · geplante Unterbrechung','shutdown':'Abschalten · geplante Unterbrechung','loading':'Beschickung · geplante Wiederaufnahme','preparation':'Vorbereitung · geplante Wiederaufnahme','ready':'Bereit zur Wiederaufnahme'}[phase]||phaseLabels[phase]):manual&&phase==='garage'?'Garagierung + '+(closure.terminal?'Betriebsende':'Standby'):manual&&phase==='shutdown'?'Abschalten – '+(closure.terminal?'Feierabend':'Standby'):manual&&phase==='weather'&&!closure?.waiting&&!p.garage?'Abgestellt · Standby':phase==='weather'&&closure?.waiting?'Wetterbereitschaft · '+(p.garage?'Garagierung':'Abstellung')+' ausstehend':phase==='endWaiting'?'Betriebsende · '+(p.garage?'Garagierung':'Abstellung')+' ausstehend':phase==='clearing'&&closure?.weather&&!closure.terminal?'Auslauf zur Garagierung · Wetterbereitschaft':phase==='garage'&&closure?.weather?'Garagierung + '+(closure.terminal?'Betriebsende':'Wetterbereitschaft'):phase==='shutdown'&&closure?.weather?'Abstellung + '+(closure.terminal?'Betriebsende':'Wetterbereitschaft'):phaseLabels[phase];
  const events=(old?.events||[]).map(e=>({...e,label:e.label||phaseLabels[e.phase]}));
  if(events.at(-1)?.phase!==phase||events.at(-1)?.label!==label)events.push({phase,minute:current,label,initial:!events.length,...(phase==='staffRide'?{riders:proposedRiders,routingVersion:4}: {})});
  // Retain the morning's proposed passenger list; later reallocations must not rewrite it.
  const recordedRide=events.find(e=>e.phase==='staffRide'&&[3,4].includes(e.routingVersion)&&Array.isArray(e.riders));
  const riders=recordedRide?.riders||proposedRiders;
  const step=closure&&['clearing','garage','shutdown','loading','preparation'].includes(phase)?{id:phase,label:phaseLabels[phase],start:closure.reloadAt??closure.garageAt,end:closure.reloadAt!==null?closure.readyAt:closure.finishedAt}:plan.steps.find(x=>x.id===phase&&x.start<=current&&current<x.end);
  const next=['off','weatherHome','fault','garaged','finished'].includes(phase)?null:plan.steps.find(x=>x.start>current);
  return {name:u.name,team:u.team,area:u.area,profile:p,hours:h,closure,manualOrder,weatherReloads,minute:current,warning:plan.conflict?(delay?'Personal verspätet – voraussichtlich bereit um '+time(plan.readyAt)+' Uhr':'Zeitkonflikt im Profil'):'',delay,phase,label,reason,steps:plan.steps,firstRide:p.staffRide?minute(p.firstRide):null,access,accessBlocked,arrival:plan.arrival,targetArrival:plan.target,readyAt:plan.readyAt,finish:closure?.terminal&&closure.finishedAt!==null?closure.finishedAt:plan.finish,step:step||null,next:next||null,riders,seenOpen,eveningSeen,evening:ev,events:events.slice(-100)};
 });
 // Add planned personnel ride / loading / garage to the computed individual display.
 const regularCrew=regularAssignments(live,now,prior);
 const eveningCrew=eveningStaff(model,now,lifts,live,prior,regularCrew,items,report,settings).map(c=>manualEnd?{...c,id:null,name:'Nicht besetzt – Dienstende'}:c);
 for(const l of lifts){const crew=eveningCrew.filter(c=>c.lift===l.name);l.eveningStaff=crew;if(crew.some(c=>!c.id))l.warning='Abendbesetzung unvollständig – bitte Einsatzplanung prüfen.';}
 const rows=live.rows.map(r=>{
  if(manualEnd){
   if(['free','sick','vacation'].includes(r.person.status))return {person:r.person,homeTeam:r.homeTeam,team:r.homeTeam,station:'',kind:r.person.status,label:S().liveLabels[r.person.status],detail:r.person.status==='free'?'Planmäßiger freier Tag':r.detail,events:[],mealUncovered:false};
   return {person:r.person,homeTeam:r.homeTeam,team:r.homeTeam,station:'',kind:'off',label:'Dienstende',detail:'Seit '+time(manualEnd.minute)+' Uhr für heute im Feierabend (manuell freigegeben).',events:[],mealUncovered:false};
  }
  let journey=journeys.get(r.person.id);
  if(r.person.role==='apprentice'&&r.training&&current>=540&&prior?.minute>=420){
   const former=prior.rows?.find(x=>x.person.id===r.person.id);
   if(former){journey=null;if(former.personnelRoute)r={...r,personnelRoute:former.personnelRoute};}
  }
  if(journey)r={...r,personnelRoute:journey.segments};
  const evening=eveningCrew.find(c=>c.id===r.person.id);
  if(evening){const l=lifts.find(x=>x.name===evening.lift);return {...r,team:evening.team,station:evening.station,kind:'evening',label:'Abenddienst',detail:l.label+(current>=1020?' · Überstunden':''),assignmentLabel:l.name+' · '+evening.station,until:evening.until};}
  // The regular shift is nominally until 17:00. Active station crew stays for the
  // actual planned closing phases, without extending everyone else's shift.
  if(current>=1020&&r.person.status==='duty'){
   const assigned=regularCrew.find(x=>x.id===r.person.id);
   const activeLift=assigned&&assignedLifts(lifts,assigned).find(l=>closingPhases.has(l.phase)&&(l.phase==='endWaiting'||current<l.finish));
   if(activeLift&&!activeLift.evening)return {...r,team:assigned.team,station:assigned.station,kind:activeLift.phase==='operation'?'station':activeLift.phase,label:activeLift.phase==='operation'?'Stationsdienst':activeLift.label,detail:'Nach Tagesablauf an der Anlage eingeteilt · Überstunden',assignmentLabel:activeLift.name+' · '+assigned.station,until:activeLift.phase==='endWaiting'?null:activeLift.step?.end||activeLift.finish};
  }
  const relevant=assignedLifts(lifts,r);
  const active=journey?.segments.find(seg=>seg.start<=current&&current<seg.end);
  const next=journey?.segments.find(seg=>seg.start>current);
  const arrival=journey?.segments.at(-1)?.end;
  const canTravel=['preparation','station','check','training','reserve'].includes(r.kind);
  if(journey&&canTravel&&current>=420&&current<arrival){
   const dest=lifts.find(l=>l.name===journey.destination),failed=dest?.accessBlocked||journey.segments.filter(seg=>seg.kind==='staffRide'&&seg.start<=current).some(seg=>{const l=lifts.find(x=>x.name===seg.lift);return !l||['weather','weatherHome','fault','off','check'].includes(l.phase);});
   if(failed)return {...r,kind:'travel',label:'Mit Skidoo unterwegs',detail:'Personalfahrt nicht verfügbar – alternative Stationsanfahrt.',assignmentLabel:journey.destination+' · '+journey.station,until:arrival,personnelRoute:[{kind:'travel',transport:'skidoo',lift:journey.destination,start:Math.max(420,journey.segments[0].start),end:arrival}]};
   if(active?.kind==='staffRide'){
    const l=lifts.find(x=>x.name===active.lift);
    if(l?.phase==='staffRide')return {...r,kind:'staffRide',label:'Personalfahrt läuft',detail:'Weiter zur '+journey.station+' der '+journey.destination+'.',assignmentLabel:active.lift+' · Personalfahrt',until:active.end,personnelRoute:journey.segments};
   }
   if(active?.kind==='travel')return {...r,kind:'travel',label:active.transport==='ski'?'Mit Ski unterwegs':active.transport==='skidoo'?'Mit Skidoo unterwegs':'Mit Skidoo / Ski unterwegs',detail:active.lift===journey.destination?'Anfahrt zur '+journey.station+' der '+journey.destination+'.':'Weiterfahrt zur '+active.lift+' für die nächste Personalfahrt.',assignmentLabel:active.lift+' · Anfahrt',until:active.end,personnelRoute:journey.segments};
   if(next?.kind==='staffRide')return {...r,kind:'awaiting',label:'Wartet auf Personalfahrt',detail:'Geplante Auffahrt mit '+next.lift+' um '+time(next.start)+' Uhr.',assignmentLabel:next.lift+' · Personalzufahrt',until:next.start,personnelRoute:journey.segments};
   if(next?.kind==='travel')return {...r,kind:'awaiting',label:'Anfahrt später geplant',detail:'Weiterfahrt ab '+time(next.start)+' Uhr, Ankunft ab '+time(arrival)+' Uhr.',assignmentLabel:journey.destination+' · Personalzufahrt',until:next.start,personnelRoute:journey.segments};
  }
  const stationLift=r.team==='uebung'&&r.station?.includes('Förderband')?null:relevant[0];
  if(stationLift&&!stationLift.profile.garage&&r.station&&['preparation','station','check','training'].includes(r.kind)&&current>=420&&current<stationLift.arrival&&!journey){
   return {...r,kind:'awaiting',label:'Stationsankunft später',detail:'Ankunft an der Anlage geplant ab '+time(stationLift.arrival)+' Uhr.',assignmentLabel:stationLift.name+' · Personalzufahrt',until:stationLift.arrival};
  }
  if(stationLift&&!stationLift.profile.garage&&r.station&&['preparation','station','check'].includes(r.kind)&&current>=stationLift.arrival&&current<stationLift.readyAt&&stationLift.phase==='preparation'){
   return {...r,kind:'preparation',label:'Betriebsvorbereitung',detail:'Vorbereitung und Kontrollen an der Station.',assignmentLabel:stationLift.name+' · '+r.station,until:stationLift.readyAt};
  }
  if(r.kind==='training'&&r.training?.kind==='station'){
   const trainingLift=lifts.find(l=>l.name===r.training.lift);
   if(trainingLift&&['loading','garage','clearing','shutdown'].includes(trainingLift.phase))return {...r,detail:r.detail+' · '+trainingLift.label,until:trainingLift.step?.end};
   if(trainingLift&&['garaged','finished'].includes(trainingLift.phase)&&current>=trainingLift.finish)return {...r,kind:'off',label:'Dienstende',detail:'Ausbildungstag beendet – Anlage in Nachtstellung.',station:'',assignmentLabel:''};
  }
  const waitingEnd=relevant.find(l=>l.phase==='endWaiting');
  if(waitingEnd&&r.station&&['preparation','wrapup','station','check','weather','training'].includes(r.kind))return {...r,kind:'endWaiting',label:waitingEnd.label,detail:'Tagesbetrieb beendet, Mannschaft bleibt bis zur Abstellung an der Station.',assignmentLabel:waitingEnd.name+' · '+r.station};
  const activity=relevant.find(l=>['loading','garage','clearing','shutdown'].includes(l.phase)||l.manualOrder?.type==='start'&&l.phase==='preparation');
  if(activity&&['preparation','wrapup','station','check','weather'].includes(r.kind))return {...r,kind:activity.phase,label:activity.label,detail:'Nach Tagesablauf an der Anlage eingeteilt.',assignmentLabel:activity.name+' · '+(r.station||'Stationsdienst'),until:activity.step?.end};
  if(r.station&&relevant.length&&relevant.every(l=>['garaged','finished','weatherHome'].includes(l.phase)&&(!l.closure||l.closure.terminal))&&['wrapup','station','check','weather','endWaiting'].includes(r.kind)&&current>=Math.max(...relevant.map(l=>l.finish)))return {...r,kind:'off',label:'Dienstende',detail:'Anlage in Nachtstellung. Für heute Feierabend.',station:'',assignmentLabel:''};
  if(r.kind==='check'&&r.station&&relevant.some(l=>l.manualOrder?.type==='start'&&l.phase==='operation'))return {...r,kind:'station',label:'Stationsdienst',detail:'Manuelle Vorbereitung abgeschlossen – Stationsdienst.'};
  if(r.kind==='check'&&r.station&&relevant.some(l=>l.manualOrder&&l.manualOrder.type!=='auto'&&['weather','weatherGaraged','endWaiting'].includes(l.phase)))return {...r,kind:'weather',label:'Bereitschaft an der Station',detail:'Manueller Anlagenauftrag – Mannschaft bleibt eingeteilt.'};
  if(r.kind==='check'&&r.station&&relevant.some(l=>['ready','check'].includes(l.phase)&&current>=l.readyAt)&&!relevant.some(l=>l.accessBlocked||l.phase==='fault'))return {...r,kind:'station',label:'Bereit an der Station',detail:'Mannschaft an der Station – wartet auf die Betriebsfreigabe.'};
  if(r.kind==='off')return {...r,label:current<420?'Dienstbeginn um 07:00':'Dienstende',detail:current<420?'Ein guter Start in den Skitag ab 07:00 Uhr.':'Für heute Feierabend.'};
  return r;
 });

 const logEvents=[...(prior?.logEvents||[])];
 for(const j of incidents.filter(j=>!j.done)){
  const assignment=live.patrolWork?.find(x=>x.id===j.id);
  if(assignment?.person){if(j.person!==assignment.person||j.end==null){j.person=assignment.person;j.end=current+(j.remaining??j.duration)+(assignment.travelMinutes||0);j.startedAt=current;}}
  else if(j.end!=null){j.remaining=Math.max(1,j.end-current);j.end=null;j.person=null;}
 }
 const patrol=patrolCycle(model,now,items,live,lifts,rows,prior,report,settings,incidents);
 const snowClearing=g.OperationsClearing?.build(now,lifts,rows,prior,report,settings,patrol,manualEnd)||null;
 for(const r of rows){const j=patrol.active.find(j=>j.person===r.person.id);if(j&&r.kind==='patrol'&&!manualEnd){r.detail=j.label+' · '+j.location;r.assignmentLabel=j.area+' · '+j.location;r.patrolTask=j;r.until=j.end;}}

 const logOnce=(key,condition,source,body)=>{if(condition&&!logEvents.some(e=>e.key===key))logEvents.push({key,minute:current,source,kind:'summary',body});};
 for(const t of snowClearing?.tasks||[])if(t.scope==='outdoor'&&t.depth>=5&&t.state==='active')logOnce('snow-support-'+t.site,true,t.lift,t.station+': Zusätzliche Schneeräumung eingeteilt.');
 for(const l of lifts)if(l.manualOrder)logOnce('anlagenauftrag-'+l.name+'-'+l.manualOrder.id,true,l.name,'Manueller Auftrag: '+orderLabels[l.manualOrder.type]+'.');
 const crossed=(n)=>current>=n&&(prior?prior.minute<n:current<n+5);
 logOnce('dienstbeginn',crossed(420),'Personal','Die Frühmannschaft hat ihren Dienst angetreten.');
 for(const lift of lifts)if(lift.delay>0&&current>=lift.hours.start&&current<lift.readyAt&&['waiting','waitTravel','travel','preparation','ready','accessRide','accessWait'].includes(lift.phase))logOnce('personalverspaetung-'+lift.name,true,lift.name,'Personal verspätet. Betriebsaufnahme voraussichtlich ab '+time(lift.readyAt)+' Uhr.');
 logOnce('mittag',current>=690&&current<840&&rows.some(r=>r.kind==='relief'),'Personal','Die Mittagsablösen laufen.');
 for(const r of live.pauses||[]){
  if(r.away&&rows.some(x=>x.person.id===r.person.id&&x.mealWaiting))logOnce('ablöse-wartet-'+r.person.id,true,'Personal',r.person.name+': Mittagsablöse noch unterwegs oder nicht verfügbar. Pause vorerst an der Station.');
  if(r.away&&r.relief&&rows.some(x=>x.person.id===r.person.id&&x.kind==='pause'&&!x.station)&&rows.some(x=>x.person.id===r.relief.id&&x.kind==='relief'))logOnce('ablöse-start-'+r.person.id+'-'+r.start,true,'Personal',r.relief.name+' übernimmt '+r.station+' von '+r.person.name+'.');
 }
 for(const j of patrol.tasks.filter(j=>j.priority<=2)){if(j.priority===1)logOnce('pistendienst-auftrag-'+j.id,true,j.location,j.label+' – Auftrag eingetragen.');if(j.startedAt!=null)logOnce('pistendienst-start-'+j.id,true,j.location,j.label+' – '+(j.name||'Pistendienst')+' unterwegs.');if(j.done)logOnce('pistendienst-done-'+j.id,true,j.location,j.label+' – erledigt.');}
 for(const j of live.patrolWork||[])if(j.type==='rescue')logOnce('erste-hilfe-'+j.id,true,j.location,'Interner Erste-Hilfe-Auftrag – Pistendienst übernimmt.');
 for(const j of incidents.filter(j=>j.done))logOnce('rettung-fertig-'+j.id,true,j.location,'Interne Rettungsübung abgeschlossen – Pistendienst übernimmt die Nachkontrolle.');
 for(const j of live.patrolWork||[])if(j.type==='helicopter')logOnce('helikopter-'+j.id,true,j.location,'Interner Hubschrauberauftrag – Pistensperre und ggf. Anlagenhalt mit der Einsatzleitung abstimmen.');

 const completed=lifts.length>0&&lifts.every(l=>['garaged','finished','off','weatherHome'].includes(l.phase));
 logOnce('nachtstellung',current>=840&&completed&&lifts.some(l=>l.seenOpen),'Betriebsleitung','Alle Anlagen sind in Nachtstellung oder heute außer Betrieb.');
 const onDuty=rows.some(r=>!['off','free','home','sick','vacation'].includes(r.kind));
 if(manualEnd)logOnce('manuelles-dienstende-'+manualEnd.minute,true,'Personal','Die Mannschaft hat um '+time(manualEnd.minute)+' Uhr manuell Dienstende erhalten. Einen schönen Feierabend!');
 if(!manualEnd&&prior?.manualDutyEnd)logOnce('dienstende-aufgehoben-'+prior.manualDutyEnd.minute,true,'Personal','Das manuelle Dienstende wurde aufgehoben. Die normale Einsatzplanung gilt wieder.');
 logOnce('dienstende',!manualEnd&&current>=840&&!onDuty&&prior?.rows?.some(r=>!['off','free','home','sick','vacation'].includes(r.kind)),'Personal','Die Seilbahnmannschaft hat Dienstende. Einen schönen Feierabend!');
 for(const l of lifts){const incident=(model.patrolJobs||[]).find(j=>j.day===day&&j.type==='helicopter'&&!j.done&&j.start<=current&&j.haltLift===l.name);if(incident&&['operation','evening'].includes(l.phase)){l.phase='check';l.label='Kurzer Halt – Rettungseinsatz';l.reason='Interner Anlagenhalt auf Anforderung der Einsatzleitung. Öffentlicher Tagesstatus bleibt bei einer kurzen Unterbrechung unverändert.';logOnce('rettungshalt-'+incident.id+'-'+l.name,true,l.name,l.label);}}
 const stationGroups=stationOverview(live,lifts,rows,eveningCrew,now);
 for(const l of lifts){const group=stationGroups.find(g=>g.team===l.team);const needed=group?.stations.filter(s=>!s.name.includes('Förderband')&&(l.team!=='kaiser'||s.name==='Mittelstation'||(l.name==='Kaisersteinbahn I'?s.name==='Talstation':s.name==='Bergstation')))||[];
  if(['operation','evening'].includes(l.phase)&&(manualEnd||!needed.length||needed.some(s=>!s.required||!s.complete))){l.phase='check';l.label='Anlage steht – Besetzung fehlt';l.reason='Kein Betrieb ohne vollständige Stationsbesetzung.';logOnce('personalhalt-'+l.name+'-'+current,prior?.lifts?.find(x=>x.name===l.name)?.label!==l.label,l.name,l.label);}
 }
 // Record the final checked phase, not a preliminary operation later rejected for missing staff.
 for(const l of lifts)if(l.manualOrder?.type==='start'&&!l.manualOrder.interrupted&&l.phase==='operation'){l.manualOrder.completed=true;l.closure=null;}
 for(const l of lifts){const last=l.events.at(-1);if(last?.phase!==l.phase||last?.label!==l.label){const event={phase:l.phase,minute:current,label:l.label};if(last?.minute===current)l.events[l.events.length-1]=event;else l.events.push(event);}}
 return {version:8,day,minute:current,snowClearing,incidents,patrolLocations:patrol.locations,lifts,rows,stationGroups,manualDutyEnd:manualEnd,regularCrew:manualEnd?[]:regularCrew,eveningStaff:eveningCrew,lunchPlan:live.pauses||[],pisteStatuses:Object.fromEntries(items.filter(x=>x.type==='piste').map(x=>[x.id,x.status])),patrolTasks:patrol.tasks,patrolWork:[...(live.patrolWork||[]).map(j=>{const auto=incidents.find(k=>k.id===j.id);return auto?{...j,end:auto.end}:j;}),...patrol.active].map(j=>manualEnd?{...j,person:null,name:'Unbesetzt – Dienstende'}:j),closureChecks:live.closures||[],logEvents};
}
g.OperationsLifecycle={phaseLabels,defaultProfile,minimumMinutes,routeGateway,preferDorfbahn,accessPlan,profile,setProfile,schedule,plannedEvening,stationOverview,dutyEnd,setDutyEnd,liftOrder,setLiftOrder,orderLabels,readiness,pendingReadiness,simulatedDelay,simulatedIncidents,staffingBlock,neededStations,build,time};
})(typeof window==='undefined'?globalThis:window);
