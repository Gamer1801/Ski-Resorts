(function(g){
'use strict';
// Internal model only; neither starting a lift nor confirming a real machine state.
const P=()=>g.OperationsPersonnel,S=()=>g.OperationsStaffing,R=()=>g.OperationsRules;
const rideNames=new Set(['Kaisersteinbahn I','Dorfalmbahn','Spitzalmbahn']);
const coupledNames=new Set(['Kaisersteinbahn I','Kaisersteinbahn II','Jägerwaldbahn','Wettersteinbahn','Dorfalmbahn','Spitzalmbahn','Steinkopfbahn']);
const gateways=new Set(['Kaisersteinbahn I','Dorfalmbahn']);
const valleyNames=new Set(['Weltcup','Übungshanglift']);
const upperStJakob=new Set(['Schartenlift','Steinkopfbahn','Hochkopflift']);
const phaseLabels={night:'Nachtruhe',off:'Heute außer Betrieb',weather:'Wetterbereitschaft',weatherHome:'Heute wetterbedingt außer Betrieb',check:'Betriebslage prüfen',fault:'Technische Störung',preparation:'Betriebsvorbereitung',accessRide:'Mannschaft auf Personalfahrt',accessWait:'Mannschaft wartet auf Personalfahrt',waitTravel:'Mannschaft wartet auf Weiterfahrt',waiting:'Personalankunft später geplant',travel:'Anfahrt zur Station',loading:'Beschickung läuft',staffRide:'Personalfahrt läuft',ready:'Betriebsbereit / Kontrollen',operation:'In Betrieb',eveningReady:'Vorbereitung Abendbetrieb',evening:'Abendbetrieb',clearing:'Betriebsschluss / Auslauf',garage:'Garagierung läuft',shutdown:'Anlage wird abgestellt',garaged:'Anlage garagiert',finished:'Anlage abgestellt'};
const minute=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):null;
const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const stationLead=45;
const arrivalTarget=h=>Math.max(420,h.start-stationLead);
const minimumMinutes=name=>name==='Spitzalmbahn'?25:coupledNames.has(name)?20:1;
function routeGateway(u){
 if(gateways.has(u.name)||valleyNames.has(u.name))return null;
 return u.area==='St. Jakob'?'Dorfalmbahn':'Kaisersteinbahn I';
}
function defaultProfile(u){
 const rail=coupledNames.has(u.name),ride=rideNames.has(u.name),min=minimumMinutes(u.name);
 const spitz=u.name==='Spitzalmbahn';
 return {garage:rail,staffRide:ride,loadAfterRide:u.name==='Kaisersteinbahn I',staffCabins:u.name==='Kaisersteinbahn I'?4:null,garageLocation:u.name==='Kaisersteinbahn I'?'Mittelstation':null,transport:spitz?'ski':'mixed',travelMinutes:spitz?1:15,firstRide:gateways.has(u.name)?'07:25':spitz?'08:06':rail?'08:15':'07:15',rideMinutes:10,loadMinutes:rail?min:10,clearMinutes:10,garageMinutes:rail?min:20,shutdownMinutes:10};
}
const fields=[['travelMinutes',1,60],['rideMinutes',1,60],['loadMinutes',1,60],['clearMinutes',0,60],['garageMinutes',1,90],['shutdownMinutes',1,60]];
function basicProfile(model,u){
 const d=defaultProfile(u),x={...d,...model?.lifecycleProfiles?.[u.name],garage:d.garage,staffRide:d.staffRide,loadAfterRide:d.loadAfterRide,staffCabins:d.staffCabins,garageLocation:d.garageLocation};
 // Apply the new minima to old stored profiles without discarding unrelated custom settings.
 for(const [k,a,b] of fields)if(!Number.isInteger(x[k])||x[k]<a||x[k]>b)x[k]=d[k];
 if(!['mixed','skidoo','ski'].includes(x.transport))x.transport=d.transport;
 if(u.name==='Spitzalmbahn'){x.transport='ski';x.travelMinutes=1;}
 if(x.garage){x.loadMinutes=Math.max(x.loadMinutes,minimumMinutes(u.name));x.garageMinutes=Math.max(x.garageMinutes,minimumMinutes(u.name));}
 if(minute(x.firstRide)===null||minute(x.firstRide)<420||minute(x.firstRide)>720)x.firstRide=d.firstRide;
 if(x.garage&&!x.loadAfterRide)x.firstRide=time(Math.max(minute(x.firstRide),420+x.loadMinutes));
 return x;
}
function accessPlan(model,u,p=basicProfile(model,u),hours=null){
 const via=routeGateway(u);if(!via)return null;
 const gateway=S().planningUnits().find(x=>x.name===via),gp=basicProfile(model,gateway);
 const start=minute(gp.firstRide),end=start+gp.rideMinutes;
 const first={kind:'staffRide',lift:via,start,end};
 const h=hours||R().effectiveHours(u.item||{name:u.name,type:'lift'},{},{});
 const finalArrival=last=>Math.max(last+p.travelMinutes,p.garage?0:arrivalTarget(h));
 if(upperStJakob.has(u.name)){
  // Everyone assigned to the upper area uses both feeder rides. The one-minute
  // ski transfer is already the enforced Spitzalmbahn profile; the final
  // approach uses the destination's configurable travel time and transport.
  const spitz=S().planningUnits().find(x=>x.name==='Spitzalmbahn'),sp=profile(model,spitz);
  const transferEnd=end+sp.travelMinutes,secondStart=minute(sp.firstRide),secondEnd=secondStart+sp.rideMinutes,arrival=finalArrival(secondEnd);
  return {via:via+' → Spitzalmbahn',start,end:secondEnd,arrival,transport:p.transport,legs:[first,
   {kind:'travel',lift:'Spitzalmbahn',start:end,end:transferEnd,transport:'ski'},
   {kind:'staffRide',lift:'Spitzalmbahn',start:secondStart,end:secondEnd},
   {kind:'travel',lift:u.name,start:arrival-p.travelMinutes,end:arrival,transport:p.transport}]};
 }
 const arrival=finalArrival(end);
 return {via,start,end,arrival,transport:p.transport,legs:[first,{kind:'travel',lift:u.name,start:arrival-p.travelMinutes,end:arrival,transport:p.transport}]};
}
function profile(model,u){
 const p=basicProfile(model,u),access=accessPlan(model,u,p);
 // A feeder arrives first, then the team reaches the next lift and prepares it.
 if(access&&p.garage)p.firstRide=time(Math.max(u.name==='Spitzalmbahn'&&!model?.lifecycleProfiles?.[u.name]?.firstRide?0:minute(p.firstRide),access.arrival+5+p.loadMinutes));
 return p;
}
function setProfile(model,name,values,items=[]){
 const u=S().planningUnits(items).find(x=>x.name===name&&x.name!=='Förderband St. Jakob');if(!u||!model||!values)throw Error('Anlage fehlt.');
 const base=profile(model,u),next={...base};for(const k of Object.keys(base))if(Object.hasOwn(values,k))next[k]=values[k];
 next.staffRide=base.staffRide;next.garage=base.garage;next.loadAfterRide=base.loadAfterRide;next.staffCabins=base.staffCabins;next.garageLocation=base.garageLocation;
 if(name==='Spitzalmbahn'){next.transport='ski';next.travelMinutes=1;}
 if(!['mixed','skidoo','ski'].includes(next.transport)||fields.some(([k,a,b])=>!Number.isInteger(next[k])||next[k]<a||next[k]>b)||minute(next.firstRide)===null||minute(next.firstRide)<420||minute(next.firstRide)>720)throw Error('Ungültige Zeiten: Dienstbeginn frühestens 07:00 Uhr. Bitte gültige Minutenwerte eintragen.');
 // Increasing loading time must not make saving impossible. Move the completion/ride time later instead.
 if(next.garage){next.loadMinutes=Math.max(next.loadMinutes,minimumMinutes(name));next.garageMinutes=Math.max(next.garageMinutes,minimumMinutes(name));if(!next.loadAfterRide)next.firstRide=time(Math.max(minute(next.firstRide),420+next.loadMinutes));}
 const result=JSON.parse(JSON.stringify(model));result.lifecycleProfiles??={};result.lifecycleProfiles[name]=next;
 result.lifecycleProfiles[name]=profile(result,u);
 return result;
}
function localDay(value){return Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna'}).format(new Date(value)):'';}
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
function schedule(p,h,evening,access=null){
 const ride=minute(p.firstRide),loadStart=ride-p.loadMinutes,steps=[],target=p.garage?null:arrivalTarget(h);
 const add=(id,start,end)=>{if(Number.isFinite(start)&&Number.isFinite(end)&&end>start)steps.push({id,label:phaseLabels[id],start,end});};
 // Fixed-grip/drag lifts only need staff at the station 45 minutes before opening.
 // A feeder can run earlier; keep its established rides, delaying the final approach.
 const arrival=access?.arrival??(p.garage?420:Math.max(target,420+p.travelMinutes));
 if(access){
  add(p.garage?'preparation':'waiting',420,access.start);
  const legs=access.legs||[{kind:'staffRide',start:access.start,end:access.end},{kind:'travel',start:access.end,end:arrival}];
  let prev=access.start;
  for(const leg of legs){add(leg.kind==='staffRide'?'accessWait':'waitTravel',prev,leg.start);add(leg.kind==='staffRide'?'accessRide':'travel',leg.start,leg.end);prev=leg.end;}
 }else if(!p.garage){
  add('waiting',420,arrival-p.travelMinutes);
  add('travel',arrival-p.travelMinutes,arrival);
 }
 const prepEnd=p.garage?(p.loadAfterRide?ride:loadStart):p.staffRide?ride:arrival+stationLead;
 add('preparation',arrival,Math.max(arrival,prepEnd));if(p.garage&&!p.loadAfterRide)add('loading',loadStart,ride);if(p.staffRide)add('staffRide',ride,ride+p.rideMinutes);if(p.garage&&p.loadAfterRide)add('loading',ride+p.rideMinutes,ride+p.rideMinutes+p.loadMinutes);
 const readyAt=p.staffRide?ride+p.rideMinutes+(p.loadAfterRide?p.loadMinutes:0):Math.max(arrival,p.garage?ride:prepEnd,420+p.travelMinutes);
 add('ready',readyAt,h.start);add('operation',h.start,h.end);
 if(evening){add('eveningReady',h.end,Math.min(evening.start,evening.end));if(!evening.cancelled||evening.end>evening.start)add('evening',Math.max(h.end,evening.start),evening.end);}
 const end=evening?Math.max(h.end,evening.end):h.end,clearEnd=end+p.clearMinutes,finish=clearEnd+(p.garage?p.garageMinutes:p.shutdownMinutes);
 add('clearing',end,clearEnd);add(p.garage?'garage':'shutdown',clearEnd,finish);
 return {steps,arrival,target,readyAt,end,finish,conflict:readyAt>h.start||h.end<=h.start||finish>1440};
}
// Resolve the route from the ACTUAL assigned station, not the employee's original team.
// Only assigned mountain personnel travel. Valley feeder staff have to remain at their work station.
function personnelDestination(team,station,units){
 if(team==='uebung'&&station?.includes('Förderband'))return null;
 if(team==='kaiser')return station==='Bergstation'?'Kaisersteinbahn II':'Kaisersteinbahn I';
 return units.find(x=>x.team===team)?.name||null;
}
function personnelJourneys(model,live,units,profiles,accessPlans,hours){
 const journeys=new Map(),add=(person,team,station,training=false)=>{
  const name=personnelDestination(team,station,units),u=units.find(x=>x.name===name);if(!u)return;
  const p=profiles.get(name),access=accessPlans.get(name),segments=[];
  const ride=(lift,start,end)=>segments.push({kind:'staffRide',lift,start,end});
  if(access){
   segments.push(...access.legs.map(leg=>({...leg})));
   if(name==='Spitzalmbahn'&&station==='Bergstation')ride(name,minute(p.firstRide),minute(p.firstRide)+p.rideMinutes);
  }else if(gateways.has(name)&&station!=='Talstation'){
   ride(name,minute(p.firstRide),minute(p.firstRide)+p.rideMinutes);
  }else if(valleyNames.has(name)&&station==='Bergstation'){
   const arrival=Math.max(arrivalTarget(hours.get(name)),420+p.travelMinutes);
   segments.push({kind:'travel',lift:name,start:arrival-p.travelMinutes,end:arrival,transport:p.transport});
  }
  if(segments.length)journeys.set(person.id,{id:person.id,name:person.name,station,team,destination:name,training,segments});
 };
 for(const slot of live.plan.slots)if(slot.person&&!slot.recalled)add(slot.person,slot.team,slot.station);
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
const closingPhases=new Set(['operation','clearing','garage','shutdown']);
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
 const onStation=new Set(['station','relief','pause','preparation','loading','garage','clearing','shutdown','wrapup','weather','evening','training']);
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
    const apprentice=row.person.role==='apprentice',qualified=P().canLiftWork(row.person,now.day),independent=qualified&&(!!slot||evening.some(c=>c.id===row.person.id));
    if(row.kind==='training'&&row.training?.kind!=='station')continue;
    if(!qualified&&!apprentice)continue;
    const member={id:row.person.id,name:row.person.name,role:row.person.role,roleLabel:P().roleLabel(row.person),kind:row.kind,label:row.label,until:row.until??null,detail:row.detail||'',additional:apprentice&&!independent,driveQualified:P().canDrive(row.person,team.id,now.day)};
    if(pausedAway){away.push(member);continue;}
    const enRoute=row.personnelRoute?.length&&current<row.personnelRoute.at(-1).end;
    const blocked=linked.some(l=>l.accessBlocked)&&(row.kind==='weather'||row.kind==='check'||enRoute);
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
function build(model,now,items=[],report=null,settings={},previous=null){
 const {day,minute:current}=now,prior=previous?.day===day&&previous.version===8?previous:null,live=S().livePersonnel(model,now,items,report,settings,prior?.rows||[]),context={...report?.weather,day,hour:Math.floor(current/60),minute:current%60};
 const manualEnd=dutyEnd(model,now);
 const chosen=S().plannedUnits(model,day,settings),units=S().planningUnits(items).filter(u=>u.name!=='Förderband St. Jakob');
 const hours=new Map(units.map(u=>[u.name,R().effectiveHours(u.item||{name:u.name,type:'lift'},context,settings)]));
 const profiles=new Map(units.map(u=>[u.name,profile(model,u)])),accessPlans=new Map(units.map(u=>[u.name,accessPlan(model,u,profiles.get(u.name),hours.get(u.name))]));
 const journeys=personnelJourneys(model,live,units,profiles,accessPlans,hours);
 const seasons=Array.isArray(settings.seasons)?settings.seasons:[],validSeasons=seasons.filter(s=>P().dayOK(s.start)&&P().dayOK(s.end)&&s.start<=s.end),notWinter=validSeasons.length>0&&!validSeasons.some(s=>s.type==='winter'&&s.start<=day&&day<=s.end);
 const lifts=units.map(u=>{
  const old=prior?.lifts?.find(x=>x.name===u.name),p=profiles.get(u.name),h=hours.get(u.name),ev=eveningWindow(u.name,day,report,settings,old,current,h,items),access=accessPlans.get(u.name),plan=schedule(p,h,ev,access);
  const item=u.item,mode=chosen[u.name]||'full',inHours=current>=h.start&&current<h.end,nightHours=!!ev&&current>=ev.start&&current<ev.end;
  const observed=(report?.observations?.[item?.id]||[]).filter(o=>localDay(o.at)===day||!o.at&&localDay(report?.evaluatedAt)===day);
  const seenOpen=!!old?.seenOpen||observed.some(x=>x.status==='open')||!!(item?.status==='open'&&(current>=h.start));
  const eveningSeen=!!old?.eveningSeen||!!(item?.status==='open'&&nightHours);
  const state=S().unitState(item,now,report,settings,{manual:['Weltcup','Kaiserfelsbahn'].includes(u.name),planned:mode});
  const accessBlocked=!!access&&access.legs.filter(leg=>leg.kind==='staffRide').some(leg=>{
   const feeder=units.find(v=>v.name===leg.lift),state=feeder&&S().unitState(feeder.item,now,report,settings,{planned:chosen[feeder.name]||'full'});
   return !feeder?.item||feeder.item.technical_fault||['weather','home','released'].includes(state?.kind);
  });
  let phase='check',reason='';
  if(current<420){phase='night';reason='Vor regulärem Dienstbeginn.';}
  else if(notWinter){phase='off';reason='Kein Winterbetrieb laut Saisonverwaltung.';}
  else if(!item){phase='check';reason='Keine eindeutige Anlage in Supabase.';}
  else if(item.technical_fault){phase='fault';reason='Technische Störung gemeldet.';}
  else if(h.end<=h.start){phase='off';reason='Kein Betriebszeitfenster.';}
  else if((state.kind==='weather'||state.kind==='home')&&current<plan.end){phase=state.kind==='home'||old?.phase==='weatherHome'?'weatherHome':'weather';reason='Wetterbedingte Bereitschaft.';}
  else if(!seenOpen&&state.kind==='released'&&!(ev&&current>=h.end)){phase='off';reason=state.reason;}
  else if(mode==='closed'&&!seenOpen&&item.status==='closed'&&!(ev&&current>=h.end)){phase='off';reason='Betriebliche Schließung laut Vorplanung.';}
  else if(accessBlocked&&current<Math.max(h.start,access.arrival)){phase='check';reason='Personalzufahrt über '+access.via+' nicht bestätigt – Einsatz prüfen.';}
  else if(current<h.start||(plan.conflict&&current<plan.readyAt)){const step=plan.steps.find(x=>x.start<=current&&current<x.end);phase=step?.id||'ready';reason=plan.conflict?'Personalweg und Vorbereitung laut Planung; Betriebszeit und Einsatz prüfen.':phase==='waiting'?'Stationsdienst beginnt planmäßig ab '+time(plan.arrival)+' Uhr.':phase==='waitTravel'?'Mannschaft wartet auf die geplante Weiterfahrt.':'Unsere Mannschaft bereitet die Anlage vor.';}
  else if(inHours){phase=item.status==='open'?'operation':'check';reason=item.status==='open'?'Öffnungsstatus laut Datenbank.':'Keine Öffnung bestätigt – keine abgeschlossene Personalfahrt ableiten.';}
  else if(ev&&current<ev.start&&current>=h.end){phase='eveningReady';reason='Abendbetrieb laut aktuellem Tagesbericht vorgesehen.';}
  else if(nightHours){phase=item.status==='open'||item.night_enabled?'evening':'check';reason=phase==='evening'?'Abendbetrieb läuft.':'Abendbetrieb noch nicht freigegeben.';}
  else if(current>=plan.end&&(seenOpen||mode==='full'&&current>=plan.finish&&state.kind!=='weather'&&state.kind!=='home'&&state.kind!=='released'&&!['Weltcup','Kaiserfelsbahn'].includes(u.name)&&!observed.some(o=>o.status!=='outside'))){const s=plan.steps.find(x=>x.start<=current&&current<x.end);phase=current>=plan.finish?(p.garage?'garaged':'finished'):s?.id||'check';reason=seenOpen?'Tagesabschluss gemäß Betriebszeiten.':'Tagesabschluss laut Dienst- und Betriebsplan (kein früherer Öffnungsverlauf vorhanden).';}
  else {phase=state.kind==='weather'||state.kind==='home'?'weatherHome':'off';reason=phase==='weatherHome'?'Heute wetterbedingt außer Betrieb.':'Heute kein Betrieb verzeichnet.';}
  const proposedRiders=p.staffRide?[...journeys.values()].filter(j=>j.segments.some(seg=>seg.kind==='staffRide'&&seg.lift===u.name)).map(j=>({id:j.id,name:j.name,station:j.station,destination:j.destination,team:j.team})):[];
  const events=(old?.events||[]).map(e=>({...e,label:phaseLabels[e.phase]||e.label}));
  if(events.at(-1)?.phase!==phase)events.push({phase,minute:current,label:phaseLabels[phase],initial:!events.length,...(phase==='staffRide'?{riders:proposedRiders,routingVersion:4}: {})});
  // Retain the morning's proposed passenger list; later reallocations must not rewrite it.
  const recordedRide=events.find(e=>e.phase==='staffRide'&&[3,4].includes(e.routingVersion)&&Array.isArray(e.riders));
  const riders=recordedRide?.riders||proposedRiders;
  const step=plan.steps.find(x=>x.id===phase&&x.start<=current&&current<x.end);
  const next=['off','weatherHome','fault','garaged','finished'].includes(phase)?null:plan.steps.find(x=>x.start>current);
  return {name:u.name,team:u.team,area:u.area,profile:p,hours:h,warning:plan.conflict?'Zeitkonflikt im Profil':'',phase,label:phaseLabels[phase],reason,steps:plan.steps,firstRide:p.staffRide?minute(p.firstRide):null,access,accessBlocked,arrival:plan.arrival,targetArrival:plan.target,readyAt:plan.readyAt,finish:plan.finish,step:step||null,next:next||null,riders,seenOpen,eveningSeen,evening:ev,events:events.slice(-100)};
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
   const activeLift=assigned&&assignedLifts(lifts,assigned).find(l=>closingPhases.has(l.phase)&&current<l.finish);
   if(activeLift&&!activeLift.evening)return {...r,team:assigned.team,station:assigned.station,kind:activeLift.phase==='operation'?'station':activeLift.phase,label:activeLift.phase==='operation'?'Stationsdienst':activeLift.label,detail:'Nach Tagesablauf an der Anlage eingeteilt · Überstunden',assignmentLabel:activeLift.name+' · '+assigned.station,until:activeLift.step?.end||activeLift.finish};
  }
  const relevant=assignedLifts(lifts,r);
  const active=journey?.segments.find(seg=>seg.start<=current&&current<seg.end);
  const next=journey?.segments.find(seg=>seg.start>current);
  const arrival=journey?.segments.at(-1)?.end;
  const canTravel=['preparation','station','check','training','reserve'].includes(r.kind);
  if(journey&&canTravel&&current>=420&&current<arrival){
   const dest=lifts.find(l=>l.name===journey.destination),failed=dest?.accessBlocked||journey.segments.filter(seg=>seg.kind==='staffRide'&&seg.start<=current).some(seg=>{const l=lifts.find(x=>x.name===seg.lift);return !l||['weather','weatherHome','fault','off','check'].includes(l.phase);});
   if(failed)return {...r,kind:'check',label:'Personalzufahrt prüfen',detail:'Geplanter Personalweg derzeit nicht bestätigt.',assignmentLabel:journey.destination+' · '+journey.station};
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
  const activity=relevant.find(l=>['loading','garage','clearing','shutdown'].includes(l.phase));
  if(activity&&['preparation','wrapup','station','check'].includes(r.kind))return {...r,kind:activity.phase,label:activity.label,detail:'Nach Tagesablauf an der Anlage eingeteilt.',assignmentLabel:activity.name+' · '+(r.station||'Stationsdienst'),until:activity.step?.end};
  if(r.station&&relevant.length&&relevant.every(l=>['garaged','finished'].includes(l.phase))&&['wrapup','station','check'].includes(r.kind)&&current>=Math.max(...relevant.map(l=>l.finish)))return {...r,kind:'off',label:'Dienstende',detail:'Anlage in Nachtstellung. Für heute Feierabend.',station:'',assignmentLabel:''};
  if(r.kind==='off')return {...r,label:current<420?'Dienstbeginn um 07:00':'Dienstende',detail:current<420?'Ein guter Start in den Skitag ab 07:00 Uhr.':'Für heute Feierabend.'};
  return r;
 });

 const logEvents=[...(prior?.logEvents||[])];
 const logOnce=(key,condition,source,body)=>{if(condition&&!logEvents.some(e=>e.key===key))logEvents.push({key,minute:current,source,kind:'summary',body});};
 const crossed=(n)=>current>=n&&(prior?prior.minute<n:current<n+5);
 logOnce('dienstbeginn',crossed(420),'Personal','Die Frühmannschaft hat ihren Dienst angetreten.');
 logOnce('mittag',current>=690&&current<840&&rows.some(r=>r.kind==='relief'),'Personal','Die Mittagsablösen laufen.');
 const completed=lifts.length>0&&lifts.every(l=>['garaged','finished','off','weatherHome'].includes(l.phase));
 logOnce('nachtstellung',current>=840&&completed&&lifts.some(l=>l.seenOpen),'Betriebsleitung','Alle Anlagen sind in Nachtstellung oder heute außer Betrieb.');
 const onDuty=rows.some(r=>!['off','free','home','sick','vacation'].includes(r.kind));
 if(manualEnd)logOnce('manuelles-dienstende-'+manualEnd.minute,true,'Personal','Die Mannschaft hat um '+time(manualEnd.minute)+' Uhr manuell Dienstende erhalten. Einen schönen Feierabend!');
 if(!manualEnd&&prior?.manualDutyEnd)logOnce('dienstende-aufgehoben-'+prior.manualDutyEnd.minute,true,'Personal','Das manuelle Dienstende wurde aufgehoben. Die normale Einsatzplanung gilt wieder.');
 logOnce('dienstende',!manualEnd&&current>=840&&!onDuty&&prior?.rows?.some(r=>!['off','free','home','sick','vacation'].includes(r.kind)),'Personal','Die Seilbahnmannschaft hat Dienstende. Einen schönen Feierabend!');
 const stationGroups=stationOverview(live,lifts,rows,eveningCrew,now);
 return {version:8,day,minute:current,lifts,rows,stationGroups,manualDutyEnd:manualEnd,regularCrew:manualEnd?[]:regularCrew,eveningStaff:eveningCrew,patrolWork:(live.patrolWork||[]).map(j=>manualEnd?{...j,person:null,name:'Unbesetzt – Dienstende'}:j),closureChecks:live.closures||[],logEvents};
}
g.OperationsLifecycle={phaseLabels,defaultProfile,minimumMinutes,routeGateway,accessPlan,profile,setProfile,schedule,plannedEvening,stationOverview,dutyEnd,setDutyEnd,build,time};
})(typeof window==='undefined'?globalThis:window);
