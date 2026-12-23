(function(g){
'use strict';
// Internal model only; neither starting a lift nor confirming a real machine state.
const P=()=>g.OperationsPersonnel,S=()=>g.OperationsStaffing,R=()=>g.OperationsRules;
const phaseLabels={night:'Nachtruhe',off:'Kein Betrieb geplant',weather:'Wetterbereitschaft',weatherHome:'Wetter-Dienstende',check:'Betriebslage prüfen',preparation:'Betriebsvorbereitung',loading:'Beschickung',staffRide:'Personalfahrt',ready:'Kontrollen / Betriebsbereitschaft',operation:'Regulärer Betrieb',eveningReady:'Bereitschaft Abendbetrieb',evening:'Abendbetrieb',clearing:'Betriebsende / Auslauf',garage:'Garagierung',shutdown:'Abstellen / Nachbereitung',garaged:'Garagiert (Modell)',finished:'Nachbereitung beendet (Modell)'};
const minute=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):null;
const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
function defaultProfile(u){
 const icon=u.item?.icon_key, fixed=['Weltcup','Kaiserfelsbahn'].includes(u.name),rail=!fixed&&(icon==='gondola'||/^Kaisersteinbahn/.test(u.name));
 const ride=icon!=='drag'&&icon!=='belt'&&(!/lift$/i.test(u.name)||/^Weltcup$/.test(u.name));
 return {garage:rail,staffRide:ride,firstRide:u.name==='Kaisersteinbahn II'?'07:35':rail?'07:20':'07:15',rideMinutes:10,loadMinutes:10,clearMinutes:10,garageMinutes:20,shutdownMinutes:10};
}
function validProfile(p){
 if(typeof p.garage!=='boolean'||typeof p.staffRide!=='boolean')return false;
 const n=minute(p.firstRide);
 return n!==null&&n>=420&&n<=720&&(!p.garage||n-p.loadMinutes>=420)&&[['rideMinutes',1,60],['loadMinutes',1,60],['clearMinutes',0,60],['garageMinutes',1,90],['shutdownMinutes',1,60]].every(([k,a,b])=>Number.isInteger(p[k])&&p[k]>=a&&p[k]<=b);
}
function profile(model,u){const d=defaultProfile(u),x={...d,...model.lifecycleProfiles?.[u.name]};return validProfile(x)?x:d;}
function setProfile(model,name,values,items=[]){
 const u=S().planningUnits(items).find(x=>x.name===name&&x.name!=='Förderband St. Jakob');if(!u||!model||!values)throw Error('Anlage fehlt.');
 const base=profile(model,u),next={...base};for(const k of Object.keys(base))if(Object.hasOwn(values,k))next[k]=values[k];
 if(!validProfile(next))throw Error('Ungültige Zeiten: Personalfahrt frühestens 07:00, Beschickung beginnt nicht vor 07:00.');
 const result=JSON.parse(JSON.stringify(model));result.lifecycleProfiles??={};result.lifecycleProfiles[name]=next;return result;
}
function localDay(value){return Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna'}).format(new Date(value)):'';}
function eveningWindow(name,day,report,settings,previous){
 const id=name==='Kaisersteinbahn I'?'kaiserstein':name==='Jägerwaldbahn'?'jaegerwald':null;if(!id)return null;
 const config=settings.evening?.[id]||{},dateOverride=config.dates?.[day],group=report?.plan?.evening?.find(x=>x.id===id);
 // Observed evening operation in an earlier snapshot is retained even if cancelled later.
 if(previous?.eveningSeen&&previous.evening)return previous.evening;
 if(dateOverride===false||dateOverride!==true&&config.mode==='off'||localDay(report?.evaluatedAt)!==day||!group?.eligible||group.planned===false)return null;
 const member=group.members?.find(x=>x.key===name);if(!member?.eligible)return null;
 const start=minute(group.start),end=minute(group.end);return start!==null&&end!==null&&start<end?{start,end}:null;
}
function schedule(p,h,evening){
 const ride=minute(p.firstRide),loadStart=ride-p.loadMinutes,steps=[];
 const add=(id,start,end)=>{if(Number.isFinite(start)&&Number.isFinite(end)&&end>start)steps.push({id,label:phaseLabels[id],start,end});};
 const prepEnd=p.garage?loadStart:p.staffRide?ride:Math.min(h.start,450);
 add('preparation',420,Math.max(420,prepEnd));if(p.garage)add('loading',loadStart,ride);if(p.staffRide)add('staffRide',ride,ride+p.rideMinutes);
 const readyAt=p.staffRide?ride+p.rideMinutes:p.garage?ride:Math.max(420,prepEnd);
 add('ready',readyAt,h.start);add('operation',h.start,h.end);
 if(evening){add('eveningReady',h.end,evening.start);add('evening',Math.max(h.end,evening.start),evening.end);}
 const end=evening?Math.max(h.end,evening.end):h.end,clearEnd=end+p.clearMinutes,finish=clearEnd+(p.garage?p.garageMinutes:p.shutdownMinutes);
 add('clearing',end,clearEnd);add(p.garage?'garage':'shutdown',clearEnd,finish);
 return {steps,readyAt,end,finish,lateRegular:!evening&&finish>1020,conflict:readyAt>h.start||h.end<=h.start||finish>1440};
}
function riderSlots(unit,slots){
 // A gondola's uphill team uses the personnel ride. The two Kaisersteinbahn
 // sections are deliberately staggered; section I carries the middle-team first.
 return slots.filter(s=>s.person&&s.team===unit.team&&(unit.team==='kaiser'?(unit.name==='Kaisersteinbahn I'?s.station==='Mittelstation'||s.station==='Bergstation':s.station==='Bergstation'):s.station==='Bergstation')).map(s=>({id:s.person.id,name:s.person.name,station:s.station}));
}
function build(model,now,items=[],report=null,settings={},previous=null){
 const {day,minute:current}=now,prior=previous?.day===day?previous:null,live=S().livePersonnel(model,now,items,report,settings),context={...report?.weather,day,hour:Math.floor(current/60),minute:current%60};
 const chosen=S().plannedUnits(model,day),units=S().planningUnits(items).filter(u=>u.name!=='Förderband St. Jakob');
 const seasons=Array.isArray(settings.seasons)?settings.seasons:[],validSeasons=seasons.filter(s=>P().dayOK(s.start)&&P().dayOK(s.end)&&s.start<=s.end),notWinter=validSeasons.length>0&&!validSeasons.some(s=>s.type==='winter'&&s.start<=day&&day<=s.end);
 const lifts=units.map(u=>{
  const old=prior?.lifts?.find(x=>x.name===u.name),p=profile(model,u),h=R().effectiveHours(u.item||{name:u.name},context,settings),ev=eveningWindow(u.name,day,report,settings,old),plan=schedule(p,h,ev);
  const item=u.item,mode=chosen[u.name]||'full',inHours=current>=h.start&&current<h.end,nightHours=!!ev&&current>=ev.start&&current<ev.end;
  const observed=localDay(report?.evaluatedAt)===day?(report?.observations?.[item?.id]||[]):[];
  const seenOpen=!!old?.seenOpen||observed.some(x=>x.status==='open')||!!(item?.status==='open'&&(inHours||nightHours));
  const eveningSeen=!!old?.eveningSeen||!!(item?.status==='open'&&nightHours);
  const state=S().unitState(item,now,report,settings,{manual:['Weltcup','Kaiserfelsbahn'].includes(u.name),planned:mode});
  let phase='check',reason='';
  if(current<420){phase='night';reason='Vor regulärem Dienstbeginn.';}
  else if(notWinter){phase='off';reason='Kein Winterbetrieb laut Saisonverwaltung.';}
  else if(!item){phase='check';reason='Keine eindeutige Anlage in Supabase.';}
  else if(item.technical_fault){phase='check';reason='Technische Störung – Ablauf nicht als ausgeführt annehmen.';}
  else if(h.end<=h.start){phase='off';reason='Kein Betriebszeitfenster.';}
  else if(plan.conflict&&current<h.start){phase='check';reason='Zeitplan kollidiert mit Betriebszeit; Profil prüfen.';}
  else if(state.kind==='weather'||state.kind==='home'){phase=state.kind==='home'||old?.phase==='weatherHome'?'weatherHome':'weather';reason=state.reason;}
  else if(!seenOpen&&state.kind==='released'){phase='off';reason=state.reason;}
  else if(mode==='closed'&&!seenOpen&&item.status==='closed'){phase='off';reason='Betriebliche Schließung laut Vorplanung.';}
  else if(current<h.start){const s=plan.steps.find(x=>x.start<=current&&current<x.end);phase=s?.id||'ready';reason='Berechneter Vorbereitungsablauf, keine technische Rückmeldung.';}
  else if(inHours){phase=item.status==='open'?'operation':'check';reason=item.status==='open'?'Öffnungsstatus laut Datenbank.':'Keine Öffnung bestätigt – keine abgeschlossene Personalfahrt ableiten.';}
  else if(ev&&current<ev.start&&current>=h.end){phase='eveningReady';reason='Abendbetrieb laut aktuellem Tagesbericht vorgesehen.';}
  else if(nightHours){phase=item.status==='open'||item.night_enabled?'evening':'check';reason='Abendbetrieb laut Tagesbericht / Status; individuelle Abendbesetzung noch nicht modelliert.';}
  else if(seenOpen){const s=plan.steps.find(x=>x.start<=current&&current<x.end);phase=current>=plan.finish?(p.garage?'garaged':'finished'):s?.id||'check';reason='Berechnete Nachbereitung nach geplantem Betriebsende, nicht physisch bestätigt.';}
  else {phase='off';reason='Keine Öffnung für heute beobachtet; keine Garagierung als erfolgt bestätigen.';}
  const proposedRiders=p.staffRide?riderSlots(u,live.plan.slots):[];
  const events=[...(old?.events||[])];
  if(events.at(-1)?.phase!==phase)events.push({phase,minute:current,label:phaseLabels[phase],...(phase==='staffRide'?{riders:proposedRiders}: {})});
  // Retain the morning's proposed passenger list; later reallocations must not rewrite it.
  const recordedRide=events.find(e=>e.phase==='staffRide'&&Array.isArray(e.riders));
  const riders=recordedRide?.riders||proposedRiders;
  const step=plan.steps.find(x=>x.id===phase&&x.start<=current&&current<x.end);
  const next=plan.steps.find(x=>x.start>current);
  return {name:u.name,team:u.team,area:u.area,profile:p,hours:h,warning:plan.conflict?'Zeitkonflikt im Profil':plan.lateRegular?'Nachbereitung geplant nach 17:00 Uhr – Dienstzeit prüfen.':'',phase,label:phaseLabels[phase],reason,steps:plan.steps,firstRide:p.staffRide?minute(p.firstRide):null,finish:plan.finish,step:step||null,next:next||null,riders,seenOpen,eveningSeen,evening:ev,events:events.slice(-100)};
 });
 // Add planned personnel ride / loading / garage to the computed individual display.
 const rows=live.rows.map(r=>{
  const active=lifts.find(l=>l.phase==='staffRide'&&l.riders.some(x=>x.id===r.person.id));
  if(active&&['preparation','station','check'].includes(r.kind))return {...r,kind:'staffRide',label:'Personalfahrt',detail:'Geplante Personalbeförderung zur zugeteilten Station.',assignmentLabel:active.name+' · Personalfahrt',until:active.step?.end};
  const relevant=lifts.filter(l=>l.team===r.team&&(r.team!=='kaiser'||(r.station==='Bergstation'?l.name==='Kaisersteinbahn II':l.name==='Kaisersteinbahn I')));
  const activity=relevant.find(l=>l.phase==='loading'||l.phase==='garage'||l.phase==='clearing'||l.phase==='shutdown');
  if(activity&&['preparation','wrapup','station','check'].includes(r.kind))return {...r,kind:activity.phase,label:activity.label,detail:'Berechneter Anlagenablauf; keine individuelle Tätigkeitsbestätigung.',assignmentLabel:activity.name+' · '+(r.station||'Stationsdienst'),until:activity.step?.end};
  return r;
 });
 return {version:1,day,minute:current,lifts,rows};
}
g.OperationsLifecycle={phaseLabels,defaultProfile,profile,setProfile,schedule,build,time};
})(typeof window==='undefined'?globalThis:window);
