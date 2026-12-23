(function(g){
'use strict';
// Internal model only; neither starting a lift nor confirming a real machine state.
const P=()=>g.OperationsPersonnel,S=()=>g.OperationsStaffing,R=()=>g.OperationsRules;
const rideNames=new Set(['Kaisersteinbahn I','Dorfalmbahn','Spitzalmbahn']);
const phaseLabels={night:'Nachtruhe',off:'Heute außer Betrieb',weather:'Wetterbereitschaft',weatherHome:'Heute wetterbedingt außer Betrieb',check:'Betriebslage prüfen',fault:'Technische Störung',preparation:'Betriebsvorbereitung',travel:'Anfahrt zur Station',loading:'Beschickung läuft',staffRide:'Personalfahrt läuft',ready:'Betriebsbereit / Kontrollen',operation:'In Betrieb',eveningReady:'Vorbereitung Abendbetrieb',evening:'Abendbetrieb',clearing:'Betriebsschluss / Auslauf',garage:'Garagierung läuft',shutdown:'Anlage wird abgestellt',garaged:'Anlage garagiert',finished:'Anlage abgestellt'};
const minute=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):null;
const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
function defaultProfile(u){
 const icon=u.item?.icon_key, fixed=['Weltcup','Kaiserfelsbahn'].includes(u.name),rail=!fixed&&(icon==='gondola'||/^Kaisersteinbahn/.test(u.name));
 const ride=rideNames.has(u.name);
 return {garage:rail,staffRide:ride,transport:'mixed',travelMinutes:15,firstRide:rail?'07:20':'07:15',rideMinutes:10,loadMinutes:10,clearMinutes:10,garageMinutes:20,shutdownMinutes:10};
}
function validProfile(p){
 if(typeof p.garage!=='boolean'||typeof p.staffRide!=='boolean'||!['mixed','skidoo','ski'].includes(p.transport))return false;
 const n=minute(p.firstRide);
 return n!==null&&n>=420&&n<=720&&(!p.garage||n-p.loadMinutes>=420)&&[['travelMinutes',1,60],['rideMinutes',1,60],['loadMinutes',1,60],['clearMinutes',0,60],['garageMinutes',1,90],['shutdownMinutes',1,60]].every(([k,a,b])=>Number.isInteger(p[k])&&p[k]>=a&&p[k]<=b);
}
function profile(model,u){const d=defaultProfile(u),x={...d,...model.lifecycleProfiles?.[u.name],staffRide:d.staffRide};return validProfile(x)?x:d;}
function setProfile(model,name,values,items=[]){
 const u=S().planningUnits(items).find(x=>x.name===name&&x.name!=='Förderband St. Jakob');if(!u||!model||!values)throw Error('Anlage fehlt.');
 const base=profile(model,u),next={...base};for(const k of Object.keys(base))if(Object.hasOwn(values,k))next[k]=values[k];
 next.staffRide=base.staffRide;
 if(!validProfile(next))throw Error('Ungültige Zeiten: Personalfahrt frühestens 07:00, Beschickung beginnt nicht vor 07:00.');
 const result=JSON.parse(JSON.stringify(model));result.lifecycleProfiles??={};result.lifecycleProfiles[name]=next;return result;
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
function schedule(p,h,evening){
 const ride=minute(p.firstRide),loadStart=ride-p.loadMinutes,steps=[];
 const add=(id,start,end)=>{if(Number.isFinite(start)&&Number.isFinite(end)&&end>start)steps.push({id,label:phaseLabels[id],start,end});};
 const prepEnd=p.garage?loadStart:p.staffRide?ride:Math.min(h.start,Math.max(450,420+p.travelMinutes));
 add('preparation',420,Math.max(420,prepEnd));if(p.garage)add('loading',loadStart,ride);if(p.staffRide)add('staffRide',ride,ride+p.rideMinutes);
 const readyAt=p.staffRide?ride+p.rideMinutes:Math.max(420+p.travelMinutes,p.garage?ride:prepEnd);
 add('ready',readyAt,h.start);add('operation',h.start,h.end);
 if(evening){add('eveningReady',h.end,Math.min(evening.start,evening.end));if(!evening.cancelled||evening.end>evening.start)add('evening',Math.max(h.end,evening.start),evening.end);}
 const end=evening?Math.max(h.end,evening.end):h.end,clearEnd=end+p.clearMinutes,finish=clearEnd+(p.garage?p.garageMinutes:p.shutdownMinutes);
 add('clearing',end,clearEnd);add(p.garage?'garage':'shutdown',clearEnd,finish);
 return {steps,readyAt,end,finish,lateRegular:!evening&&finish>1020,conflict:readyAt>h.start||h.end<=h.start||finish>1440};
}
function riderSlots(unit,slots){
 // Only Kaisersteinbahn I, Dorfalmbahn and Spitzalmbahn have personnel rides.
 // Kaisersteinbahn II's mountain team reaches its station separately.
 return slots.filter(s=>s.person&&s.team===unit.team&&(unit.team==='kaiser'?(unit.name==='Kaisersteinbahn I'?s.station==='Mittelstation':s.station==='Bergstation'):s.station==='Bergstation')).map(s=>({id:s.person.id,name:s.person.name,station:s.station}));
}
// Keep qualified, duty-rostered evening staff unique across the two eligible lifts.
function eveningStaff(model,now,lifts,live,prior){
 const used=new Set(),A=g.OperationsAttendance,assignments=[];
 const pool=live.rows.filter(r=>r.person.status==='duty'&&P().canLiftWork(r.person)&&r.kind!=='home'&&r.kind!=='weather').map(r=>r.person);
 for(const l of lifts.filter(x=>x.evening&&now.minute>=x.hours.end&&now.minute<x.finish&&['eveningReady','evening','clearing','garage','shutdown'].includes(x.phase))){
  const need=l.team==='kaiser'?[{station:'Mittelstation',drive:true},{station:'Mittelstation',drive:false},{station:'Talstation',drive:false},{station:'Talstation',drive:false}]:[{station:'Bergstation',drive:true},{station:'Talstation',drive:false}];
  const old=prior?.eveningStaff?.filter(r=>r.lift===l.name)||[];
  const eligible=(p,slot)=>{const assigned=live.plan.slots.find(s=>s.person?.id===p.id);const otherActive=assigned&&lifts.some(x=>x.team===assigned.team&&x.name!==l.name&&['operation','evening','clearing','garage','shutdown'].includes(x.phase)&&(x.team!==l.team||assigned.station==='Bergstation'));return !used.has(p.id)&&!otherActive&&(!slot.drive||p.role==='machinist')&&!prior?.rows?.some(r=>r.person.id===p.id&&r.kind==='home');};
  for(const [i,slot] of need.entries()){
   const former=old.find(r=>r.index===i);
   const p=pool.find(p=>p.id===former?.id&&eligible(p,slot))||pool.filter(p=>eligible(p,slot)).sort((a,b)=>{
    const rank=p=>live.plan.slots.some(s=>s.person?.id===p.id&&s.team===l.team&&s.station===slot.station)?0:p.team===l.team?1:A.area(p.team)===l.area?2:p.team==='zentrale'?3:4;
    return rank(a)-rank(b)||a.id.localeCompare(b.id);
   })[0];
   if(p)used.add(p.id);
   assignments.push({lift:l.name,team:l.team,station:slot.station,drive:slot.drive,index:i,id:p?.id||null,name:p?.name||'Nicht besetzt',until:l.finish});
  }
 }
 return assignments;
}
function build(model,now,items=[],report=null,settings={},previous=null){
 const {day,minute:current}=now,prior=previous?.day===day?previous:null,live=S().livePersonnel(model,now,items,report,settings),context={...report?.weather,day,hour:Math.floor(current/60),minute:current%60};
 const chosen=S().plannedUnits(model,day),units=S().planningUnits(items).filter(u=>u.name!=='Förderband St. Jakob');
 const seasons=Array.isArray(settings.seasons)?settings.seasons:[],validSeasons=seasons.filter(s=>P().dayOK(s.start)&&P().dayOK(s.end)&&s.start<=s.end),notWinter=validSeasons.length>0&&!validSeasons.some(s=>s.type==='winter'&&s.start<=day&&day<=s.end);
 const lifts=units.map(u=>{
  const old=prior?.lifts?.find(x=>x.name===u.name),p=profile(model,u),h=R().effectiveHours(u.item||{name:u.name},context,settings),ev=eveningWindow(u.name,day,report,settings,old,current,h,items),plan=schedule(p,h,ev);
  const item=u.item,mode=chosen[u.name]||'full',inHours=current>=h.start&&current<h.end,nightHours=!!ev&&current>=ev.start&&current<ev.end;
  const observed=(report?.observations?.[item?.id]||[]).filter(o=>localDay(o.at)===day||!o.at&&localDay(report?.evaluatedAt)===day);
  const seenOpen=!!old?.seenOpen||observed.some(x=>x.status==='open')||!!(item?.status==='open'&&(current>=h.start));
  const eveningSeen=!!old?.eveningSeen||!!(item?.status==='open'&&nightHours);
  const state=S().unitState(item,now,report,settings,{manual:['Weltcup','Kaiserfelsbahn'].includes(u.name),planned:mode});
  let phase='check',reason='';
  if(current<420){phase='night';reason='Vor regulärem Dienstbeginn.';}
  else if(notWinter){phase='off';reason='Kein Winterbetrieb laut Saisonverwaltung.';}
  else if(!item){phase='check';reason='Keine eindeutige Anlage in Supabase.';}
  else if(item.technical_fault){phase='fault';reason='Technische Störung gemeldet.';}
  else if(h.end<=h.start){phase='off';reason='Kein Betriebszeitfenster.';}
  else if(plan.conflict&&current<h.start){phase='check';reason='Zeitplan kollidiert mit Betriebszeit; Profil prüfen.';}
  else if((state.kind==='weather'||state.kind==='home')&&current<plan.end){phase=state.kind==='home'||old?.phase==='weatherHome'?'weatherHome':'weather';reason='Wetterbedingte Bereitschaft.';}
  else if(!seenOpen&&state.kind==='released'){phase='off';reason=state.reason;}
  else if(mode==='closed'&&!seenOpen&&item.status==='closed'){phase='off';reason='Betriebliche Schließung laut Vorplanung.';}
  else if(current<h.start){const s=plan.steps.find(x=>x.start<=current&&current<x.end);phase=s?.id||'ready';reason='Unsere Mannschaft bereitet die Anlage vor.';}
  else if(inHours){phase=item.status==='open'?'operation':'check';reason=item.status==='open'?'Öffnungsstatus laut Datenbank.':'Keine Öffnung bestätigt – keine abgeschlossene Personalfahrt ableiten.';}
  else if(ev&&current<ev.start&&current>=h.end){phase='eveningReady';reason='Abendbetrieb laut aktuellem Tagesbericht vorgesehen.';}
  else if(nightHours){phase=item.status==='open'||item.night_enabled?'evening':'check';reason=phase==='evening'?'Abendbetrieb läuft.':'Abendbetrieb noch nicht freigegeben.';}
  else if(current>=plan.end&&(seenOpen||mode==='full'&&current>=plan.finish&&state.kind!=='weather'&&state.kind!=='home'&&state.kind!=='released'&&!['Weltcup','Kaiserfelsbahn'].includes(u.name)&&!observed.some(o=>o.status!=='outside'))){const s=plan.steps.find(x=>x.start<=current&&current<x.end);phase=current>=plan.finish?(p.garage?'garaged':'finished'):s?.id||'check';reason=seenOpen?'Tagesabschluss gemäß Betriebszeiten.':'Tagesabschluss laut Dienst- und Betriebsplan (kein früherer Öffnungsverlauf vorhanden).';}
  else {phase=state.kind==='weather'||state.kind==='home'?'weatherHome':'off';reason=phase==='weatherHome'?'Heute wetterbedingt außer Betrieb.':'Heute kein Betrieb verzeichnet.';}
  const proposedRiders=p.staffRide?riderSlots(u,live.plan.slots):[];
  const events=(old?.events||[]).map(e=>({...e,label:phaseLabels[e.phase]||e.label}));
  if(events.at(-1)?.phase!==phase)events.push({phase,minute:current,label:phaseLabels[phase],initial:!events.length,...(phase==='staffRide'?{riders:proposedRiders}: {})});
  // Retain the morning's proposed passenger list; later reallocations must not rewrite it.
  const recordedRide=events.find(e=>e.phase==='staffRide'&&Array.isArray(e.riders));
  const riders=recordedRide?.riders||proposedRiders;
  const step=plan.steps.find(x=>x.id===phase&&x.start<=current&&current<x.end);
  const next=['off','weatherHome','fault','garaged','finished'].includes(phase)?null:plan.steps.find(x=>x.start>current);
  return {name:u.name,team:u.team,area:u.area,profile:p,hours:h,warning:plan.conflict?'Zeitkonflikt im Profil':plan.lateRegular?'Nachbereitung geplant nach 17:00 Uhr – Dienstzeit prüfen.':'',phase,label:phaseLabels[phase],reason,steps:plan.steps,firstRide:p.staffRide?minute(p.firstRide):null,finish:plan.finish,step:step||null,next:next||null,riders,seenOpen,eveningSeen,evening:ev,events:events.slice(-100)};
 });
 // Add planned personnel ride / loading / garage to the computed individual display.
 const eveningCrew=eveningStaff(model,now,lifts,live,prior);
 for(const l of lifts){const crew=eveningCrew.filter(c=>c.lift===l.name);l.eveningStaff=crew;if(crew.some(c=>!c.id))l.warning='Abendbesetzung unvollständig – bitte Einsatzplanung prüfen.';}
 const rows=live.rows.map(r=>{
  const evening=eveningCrew.find(c=>c.id===r.person.id);
  if(evening){const l=lifts.find(x=>x.name===evening.lift);return {...r,team:evening.team,station:evening.station,kind:'evening',label:'Abenddienst',detail:l.label+(current>=1020?' · Überstunden':''),assignmentLabel:l.name+' · '+evening.station,until:evening.until};}
  const active=lifts.find(l=>l.phase==='staffRide'&&l.riders.some(x=>x.id===r.person.id));
  if(active&&['preparation','station','check'].includes(r.kind))return {...r,kind:'staffRide',label:'Personalfahrt läuft',detail:'Unterwegs zur zugeteilten Station.',assignmentLabel:active.name+' · Personalfahrt',until:active.step?.end};
  const relevant=lifts.filter(l=>l.team===r.team&&(r.team!=='kaiser'||(r.station==='Bergstation'?l.name==='Kaisersteinbahn II':l.name==='Kaisersteinbahn I')));
  const travel=relevant.find(l=>!l.profile.staffRide&&current>=420&&current<420+l.profile.travelMinutes&&r.station==='Bergstation'&&['preparation','loading','ready'].includes(l.phase));
  if(travel&&['preparation','station','check'].includes(r.kind))return {...r,kind:'travel',label:travel.profile.transport==='ski'?'Mit Ski unterwegs':travel.profile.transport==='skidoo'?'Mit Skidoo unterwegs':'Mit Skidoo / Ski unterwegs',detail:'Anfahrt zur Bergstation.',until:420+travel.profile.travelMinutes};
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
 logOnce('dienstende',current>=840&&!onDuty&&prior?.rows?.some(r=>!['off','free','home','sick','vacation'].includes(r.kind)),'Personal','Die Seilbahnmannschaft hat Dienstende. Einen schönen Feierabend!');
 return {version:2,day,minute:current,lifts,rows,eveningStaff:eveningCrew,logEvents};
}
g.OperationsLifecycle={phaseLabels,defaultProfile,profile,setProfile,schedule,build,time};
})(typeof window==='undefined'?globalThis:window);
