(function(g){
'use strict';
const P=()=>g.OperationsPersonnel,A=()=>g.OperationsAttendance;
const norm=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const aliases={weltcup:['weltcup','weltcuplift'],uebung:['übungshang','übungshanglift']};
const itemFor=(items,name,type='lift',alias=[])=>{const list=items.filter(x=>x.type===type&&[norm(name),...alias].includes(norm(x.name)));return list.length===1?list[0]:null};
const weatherRE=/wetter|wind|sturm|gewitter|sicht|vereis|schnee/i;
const businessRE=/geringe nachfrage|betriebliche gründe|betriebliche abhängigkeit|betriebliche vorplanung|nebensaison|kein bedarf|betriebsbedingt/i;
const localTimeFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Vienna',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const localDayFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna'});
const localDay=t=>Number.isFinite(Date.parse(t))?localDayFormatter.format(new Date(t)):'';
// A dated plan is a staffing assumption only. Never copy a public nightly closure automatically.
const planningModes={full:'Vollbetrieb (Annahme)',closed:'Betrieblich geschlossen',weather:'Wetterbereitschaft'};
function planningUnits(items=[]){
 return P().teams.filter(t=>!t.planned&&!t.support).flatMap(t=>t.units.map(name=>({team:t.id,name,area:A().area(t.id),item:itemFor(items,name,'lift',aliases[t.id]||[])})).concat(t.id==='uebung'?[{team:t.id,name:'Förderband St. Jakob',area:A().area(t.id),item:itemFor(items,'Übungshang St. Jakob','offer',['förderbandübungshangstjakob','förderbandstjakob'])}]:[]));
}
// Individual season bounds are binding; explicit dates override recurring patterns only within them.
const seasonPatterns={daily:'Täglich',weekend:'Nur Wochenende',holiday:'Wochenende und Ferien',demand:'Bei hoher Nachfrage'};
const dateWeekday=day=>new Date(day+'T12:00:00Z').getUTCDay();
function seasonFor(settings,day){return (settings?.seasons||[]).find(x=>x.type==='winter'&&x.start<=day&&day<=x.end)||null;}
function seasonLimit(model,day,name,settings={}){
 const season=seasonFor(settings,day);
 if(!season)return settings.seasons?.some(s=>s.type==='winter')?{kind:'season'}:null;
 const rule=model?.staffingSeasons?.[season.start]?.[name];
 if(rule&&P().dayOK(rule.start)&&day<rule.start)return {kind:'before',start:rule.start};
 if(rule&&P().dayOK(rule.end)&&day>rule.end)return {kind:'after',end:rule.end};
 return null;
}
function baseMode(model,day,name,settings={}){
 const season=seasonFor(settings,day);if(!season)return settings.seasons?.some(s=>s.type==='winter')?'closed':'full';
 const r=model.staffingSeasons?.[season.start]?.[name];if(!r)return 'full';
 if(seasonLimit(model,day,name,settings))return 'closed';
 const weekend=[0,6].includes(dateWeekday(day)),main=(season.periods||[]).some(p=>p.type==='main'&&p.start<=day&&day<=p.end);
 const demand=g.OperationsDemand?.resolve({...settings,main},day)||{holiday:false,demand:settings.demand||'normal'};
 if(r.pattern==='weekend'&&!weekend||r.pattern==='holiday'&&!weekend&&!demand.holiday||r.pattern==='demand'&&!['high','veryhigh'].includes(demand.demand))return 'closed';
 return 'full';
}
function planMode(model,day,name,settings={}){
 if(seasonLimit(model,day,name,settings))return 'closed';
 const v=model?.staffingPreplans?.[day]?.[name];
 return Object.hasOwn(planningModes,v)?v:baseMode(model||{},day,name,settings);
}
function plannedUnits(model,day,settings={}){
 return Object.fromEntries(planningUnits().map(u=>[u.name,planMode(model,day,u.name,settings)]).filter(([,v])=>v!=='full'));
}
function setPreplan(model,day,changes,today=day,settings={},keepFull=false){
 if(!model||!P().dayOK(day)||!P().dayOK(today)||day<today||!changes||typeof changes!=='object'||Array.isArray(changes))throw Error('Bitte gültiges aktuelles oder zukünftiges Planungsdatum auswählen.');
 const allowed=new Set(planningUnits().map(u=>u.name)),chosen={...(model.staffingPreplans?.[day]||{})};
 for(const [name,mode] of Object.entries(changes)){
  if(!allowed.has(name)||!(mode==='inherit'||Object.hasOwn(planningModes,mode)))throw Error('Ungültige Anlage oder Planungsart.');
  if(mode!=='inherit'&&seasonLimit(model,day,name,settings))continue;
  const season=seasonFor(settings,day),hasRule=!!season&&!!model.staffingSeasons?.[season.start]?.[name];
  if(mode==='inherit'||(mode==='full'&&!keepFull&&!hasRule&&baseMode(model,day,name,settings)==='full'))delete chosen[name];else chosen[name]=mode;
 }
 const next=JSON.parse(JSON.stringify(model));next.staffingPreplans??={};
 if(Object.keys(chosen).length)next.staffingPreplans[day]=chosen;else delete next.staffingPreplans[day];
 return next;
}
function setSeasonPlan(model,seasonStart,names,rule,settings){
 const season=(settings.seasons||[]).find(s=>s.type==='winter'&&s.start===seasonStart);
 if(!season||!Array.isArray(names)||!names.length||names.some(n=>!planningUnits().some(u=>u.name===n)))throw Error('Bitte Wintersaison und Anlagen auswählen.');
 if(rule&&(!P().dayOK(rule.start)||!P().dayOK(rule.end)||rule.start>rule.end||rule.start<season.start||rule.end>season.end||!Object.hasOwn(seasonPatterns,rule.pattern)))throw Error('Der Betriebszeitraum muss innerhalb der ausgewählten Wintersaison liegen.');
 const next=JSON.parse(JSON.stringify(model));next.staffingSeasons??={};next.staffingSeasons[seasonStart]??={};
 for(const name of names){if(rule)next.staffingSeasons[seasonStart][name]={start:rule.start,end:rule.end,pattern:rule.pattern};else delete next.staffingSeasons[seasonStart][name];}
 if(!Object.keys(next.staffingSeasons[seasonStart]).length)delete next.staffingSeasons[seasonStart];
 return next;
}
// Only explicit planning closures constrain regular operation, never authorize opening.
function operationalClosure(settings,day,name){
 const m=settings?.personnel;if(!m?.staffingPlanIntegrated||!P().dayOK(day))return false;
 const unit=planningUnits().find(u=>norm(u.name)===norm(name)||u.name==='Übungshanglift'&&norm(name)==='übungshang'||u.name==='Förderband St. Jakob'&&norm(name)==='übungshangstjakob');
 return !!unit&&planMode(m,day,unit.name,settings)==='closed';
}
// Forecasts are advisory; do not write weather into a permanent plan or infer a future opening.
function weatherRisk(unit,day,now,report,settings){
 if(day===now.day&&settings.extreme===true)return 'Manuelle Extremwetterlage – Personal vorhalten, Öffnung nicht freigegeben.';
 const source=report?.weather,w=source?.windSlotVersion===2&&day===now.day?g.OperationsWeather.atMinute(source,day,now.minute,settings):source;if(!w||!P().dayOK(day))return null;
 const issued=localDay(w.at||report?.evaluatedAt);
 if(!issued||issued>now.day||Date.parse(now.day)-Date.parse(issued)>86400000||day<now.day)return null;
 const rules=g.OperationsRules;if(!rules)return null;
 const key=unit.name==='Übungshanglift'?'Übungshang':unit.name;
 const known=Object.hasOwn(rules.lifts,key);
 const hours=rules.effectiveHours(unit.item||{type:'lift',name:unit.name},{day,hour:9,minute:0},settings);
 const series=((day===now.day&&w.windSlotVersion===2?w.series:w.planningSeries)||w.series||[]).filter(x=>typeof x.t==='string'&&x.t.startsWith(day+'T')&&[x.g,x.direction,x.code].every(Number.isFinite));
 const slots=series.filter(x=>{const t=Number(x.t.slice(11,13))*60+Number(x.t.slice(14,16));return t>=hours.start&&t<hours.end&&(day!==now.day||t>=now.minute-60);});
 if(day===now.day&&now.minute<hours.end&&[w.gust,w.direction,w.code].every(Number.isFinite)&&now.minute>=hours.start)slots.push({g:w.gust,direction:w.direction,code:w.code});
 if(!slots.length)return null;
 const bad=slots.filter(x=>x.g>=120||x.code>=95||(known&&rules.wind(key,{...w,day,hour:x.t?Number(x.t.slice(11,13)):Math.floor(now.minute/60),minute:x.t?Number(x.t.slice(14,16)):now.minute%60,gust:x.g,direction:x.direction},settings).bad)||g.OperationsWeather?.restriction(key,w,settings,day,x.t?Number(x.t.slice(11,13))*60+Number(x.t.slice(14,16)):now.minute)?.bad);
 if(!bad.length)return null;
 return 'Wetterprognose: '+bad.length+' kritische Prognosewerte im Betriebszeitraum (Wind / Gewitter / Schneefall). Personal vorhalten, laufend neu bewerten.';
}
// Use the SAME dependency/demand evaluation as the daily operation, with
// weather neutral and the last known snow state. Advisory for staffing only.
function forecastDisposition(model,day,now,items,report,settings){
 const rules=g.OperationsRules,w=report?.weather;
 if(!model.staffingPlanIntegrated||!rules||!w||!items.length)return new Map();
 const issued=localDay(w.at||report?.evaluatedAt);
 if(!issued||issued>now.day||Date.parse(now.day)-Date.parse(issued)>86400000)return new Map();
 const season=seasonFor(settings,day);
 if(settings.seasons?.length&&!season)return new Map();
 const main=season?(season.periods||[]).some(p=>p.type==='main'&&p.start<=day&&day<=p.end):settings.main;
 const demand=g.OperationsDemand?.resolve({...settings,main},day)||{demand:settings.demand,weekend:[0,6].includes(dateWeekday(day))};
 const cfg={...settings,personnel:model,main,...demand,extreme:false,_temporaryPass:true,snowfallRestrictions:false,_skipReadiness:true};
 const frame=rules.dayHours(cfg,day),at=Math.max(510,frame?.start??0);
 if(at>=(frame?.end??990))return new Map();
 const testItems=items.map(x=>['lift','piste','hut','offer'].includes(x.type)&&!x.technical_fault&&!cfg.locks?.[x.id]?{...x,status:'open'}:x);
 const forecast=rules.evaluate(testItems,{...w,day,hour:Math.floor(at/60),minute:at%60,gust:0,nextGust:0,direction:0,code:0,visibility:30000,series:[]},cfg);
 const reason=r=>r.ruleReason||r.reason;
 return new Map(forecast.filter(r=>r.to==='closed'&&/Geringe Nachfrage|Betriebliche Abhängigkeit|Betriebliche Vorplanung|Zugang \/ Abhängigkeit/.test(reason(r))).map(r=>[r.id,'Voraussichtliche Reserve: '+reason(r)+' (Betriebsplanung und letzte bekannte Schneelage; keine Bestätigung der tatsächlichen Schließung).']));
}
function forecastState(mode){
 if(mode==='closed')return {kind:'released',reason:'Vorplanung: betriebliche Schließung – Personal als Reserve verfügbar'};
 if(mode==='weather')return {kind:'weather',reason:'Vorplanung: Wetterbereitschaft; Dienstende erst bei bestätigtem Ausfall bis 14:00'};
 return {kind:'forecast',reason:'Vollbetriebsannahme (keine abweichende Personalvorplanung)'};
}
function unitState(item,now,report,settings,{manual=false,planned='full'}={}){
 if(!item)return {kind:'unknown',reason:'Anlage nicht eindeutig in der Datenbank gefunden – Personal vorhalten'};
 const priorLift=settings._liveSnapshot?.lifts?.find(l=>l.name===item.name||(l.name==='Übungshanglift'&&item.name==='Übungshang')),cycle=priorLift?.closure;
 const order=g.OperationsLifecycle?.liftOrder(settings.personnel,now,priorLift?.name||item.name);
 if(order?.type==='auto'&&priorLift?.manualOrder?.type==='start'&&cycle?.readyAt!=null&&cycle.readyAt<=now.minute&&item.status==='open')return {kind:'open',reason:'Automatik wieder aktiv – Anlagenstatus geöffnet'};
 if(order&&order.type!=='auto'&&!(priorLift?.manualOrder?.id===order.id&&priorLift.manualOrder.completed)&&now.minute>=420&&now.minute<1020){
  if((order.type==='end'||priorLift?.manualOrder?.effectiveType==='end')&&priorLift?.manualOrder?.id===order.id&&cycle?.terminal&&Number.isFinite(cycle.finishedAt)&&cycle.finishedAt<=now.minute)return {kind:'released',reason:'Manueller Tagesabschluss beendet'};
  return {kind:order.type==='start'?(item.status==='open'&&priorLift?.manualOrder?.id===order.id&&['ready','operation'].includes(priorLift.phase)?'open':'unknown'):'closing',reason:'Manueller Anlagenauftrag – Stationsbesetzung vorhalten'};
 }
 if(report?.weather?.windSlotVersion===2)report={...report,weather:g.OperationsWeather.atMinute(report.weather,now.day,now.minute,settings)};
 const currentHours=g.OperationsRules?.effectiveHours(item,{...report?.weather,day:now.day,hour:Math.floor(now.minute/60),minute:now.minute%60},settings);
 if(item.type==='offer'&&currentHours&&now.minute>=currentHours.end)return {kind:'released',reason:'Reguläre Betriebszeit des Angebots beendet'};
 if(!item.technical_fault&&currentHours&&now.minute<currentHours.end&&!cycle?.terminal&&planned!=='closed'&&(cycle?.planned||g.OperationsRules?.activeInterruption(settings,now.day,item.name,now.minute)))return {kind:'weather',reason:'Geplante Betriebsunterbrechung – Mannschaft bleibt eingeteilt'};
 if(cycle?.terminal&&Number.isFinite(cycle.finishedAt)&&cycle.finishedAt<=now.minute)return {kind:cycle.weather?'home':'released',reason:cycle.weather?'Tagesabschluss beendet – Dienstende':'Anlage abgestellt – Reserve verfügbar'};
 if(cycle&&(!Number.isFinite(cycle.finishedAt)||cycle.finishedAt>now.minute))return {kind:cycle.terminal?'closing':cycle.weather?'weather':'closing',reason:'Mannschaft für Abstellarbeiten an der Station'};
 if(cycle?.weather&&!cycle.terminal&&item.status!=='open')return {kind:'weather',reason:'Wetterbedingte Unterbrechung – Mannschaft bleibt bis zur Freigabe eingeteilt'};
 if(item.status==='open')return {kind:'open',reason:'Anlagenstatus geöffnet'};
 const context={...report?.weather,day:now.day,hour:Math.floor(now.minute/60),minute:now.minute%60};
 const notice=g.OperationsRules?.activeNotice(item,context)||null;
 const obs=(report?.observations?.[item.id]||[]).filter(o=>localDay(o.at)===now.day);
 const opened=obs.some(o=>o.status==='open');
 const haveObservation=obs.some(o=>['closed','preparing'].includes(o.status));
 const fresh=localDay(report?.evaluatedAt)===now.day;
 const rec=fresh?(report.recs||[]).find(r=>r.id===item.id&&r.to===item.status&&r.decision!=='Ignoriert'):null;
 const reason=[notice?.kind,rec?.ruleReason,rec?.reason].filter(Boolean).join(' · ');
 const hours=g.OperationsRules?.effectiveHours(item,context,settings)||{start:540,end:990};
 const localMinute=t=>{const parts=localTimeFormatter.formatToParts(new Date(t));return Number(parts.find(p=>p.type==='hour').value)*60+Number(parts.find(p=>p.type==='minute').value);};
 const observedFromStart=obs.some(o=>localMinute(o.at)<=hours.start+15);
 let wind=settings.extreme===true||!!(fresh&&report?.weather&&(report.weather.gust>=120||report.weather.code>=95));
 if(fresh&&report?.weather&&g.OperationsRules&&Object.hasOwn(g.OperationsRules.lifts,item.name)&&Number.isFinite(report.weather.gust)){
  const w=g.OperationsRules.wind(item.name,{...report.weather,day:now.day,hour:Math.floor(now.minute/60),minute:now.minute%60},settings);
  wind=wind||w.bad||report.weather.code>=95||settings.extreme===true;
 }
 if(fresh&&report?.weather&&g.OperationsWeather?.restriction(item.name,report.weather,settings,now.day,now.minute)?.bad)wind=true;
 if(!item.technical_fault&&item.status==='closed'&&manual&&!opened&&!priorLift?.seenOpen&&!notice&&!rec&&now.minute>=hours.start)return {kind:'released',reason:'Manuell geführte Anlage geschlossen – Reserve verfügbar'};
 if(!item.technical_fault&&item.status==='closed'&&planned==='closed'&&!weatherRE.test(reason)&&(!opened||businessRE.test(reason)))return {kind:'released',reason:'Betriebliche Schließung laut Personalvorplanung; Anlage tatsächlich geschlossen'};
 if(!item.technical_fault&&(weatherRE.test(reason)||wind)){
  // A complete all-day observation may establish no operation, but never
  // release a crew with recorded loading or an unfinished closure.
  const loaded=priorLift?.seenOpen||priorLift?.events?.some(e=>['loading','ready','operation','clearing','garage','endWaiting'].includes(e.phase));
  if(now.minute>=Math.min(840,hours.end)&&haveObservation&&observedFromStart&&!opened&&!loaded&&!cycle&&fresh&&['closed','preparing'].includes(item.status))return {kind:'home',reason:'Wetterbedingt ohne Betrieb – keine Abstellarbeiten dokumentiert'};
  if(now.minute>=Math.min(840,hours.end)&&item.type==='lift')return {kind:'closing',reason:'Wetterbedingtes Tagesende – Abstellzustand und Dienstende werden im Anlagenablauf geprüft'};
  return {kind:'weather',reason:opened?'Wetterunterbrechung nach Öffnung – Bereitschaft bleibt':'Wetterbereitschaft'+(now.minute<840?' bis 14:00 Uhr':' (Öffnungsverlauf nicht eindeutig/Anlage in Vorbereitung)')};
 }
 if(item.technical_fault)return {kind:'unknown',reason:'Technische Störung – Personal vorhalten'};
 if(item.type==='lift'&&item.status==='closed'&&!cycle&&priorLift?.seenOpen&&now.minute<hours.end)return {kind:'closing',reason:'Anlage geschlossen – Mannschaft bleibt bis zum Abschluss der Abstellarbeiten.'};
 // Explicitly planned business closure can be used from 07:00, but only
 // while the actual lift is closed and there is no contradictory restriction.
 if(item.status==='closed'&&planned==='closed'&&(!reason||businessRE.test(reason))&&(!opened||businessRE.test(reason)))return {kind:'released',reason:'Betriebliche Schließung laut Personalvorplanung; Anlage tatsächlich geschlossen'};
 if(item.status==='closed'&&planned==='weather'&&!reason)return {kind:'weather',reason:'Geplante Wetterbereitschaft – keine bestätigte dienstzeitverkürzende Beobachtung'};

 if(now.minute<hours.start)return {kind:'unknown',reason:'Vor regulärem Betriebsbeginn – Personal vorhalten'};
 if(item.status==='closed'&&(businessRE.test(reason)||(manual&&now.minute<hours.end&&!notice&&!rec)))return {kind:'released',reason:reason||'Manuell geführte Anlage geschlossen – Reserve verfügbar'};
 return {kind:'unknown',reason:item.status==='preparing'?'Anlage in Vorbereitung – Personal vorhalten':'Schließungsgrund nicht eindeutig – Personal vorhalten'};
}
const staffed=s=>!['released','home'].includes(s.kind);
function deployment(model,day,now,items=[],report=null,settings={},{forecast=false}={}){
 const live=!forecast&&day===now.day&&now.minute>=420&&now.minute<1020;
 const saved=plannedUnits(model,day,settings);
 const planning=planningUnits(items),disposition=live?new Map():forecastDisposition(model,day,now,items,report,settings);
 const units=[],requirements=[],excluded=[],restricted=[];
 for(const t of P().teams.filter(t=>!t.planned&&!t.support)){
  const add=(name,item,manual=false)=>{const planned=saved[name]||'full',risk=planned==='closed'?null:weatherRisk(planning.find(u=>u.name===name)||{name,item},day,now,report,settings);let state=live?unitState(item,now,report,settings,{manual,planned}):forecastState(planned);if(!live&&planned==='full'&&risk)state={kind:'weather',reason:risk};else if(!live&&planned==='full'&&disposition.has(item?.id)&&!['weltcup','kaiserfels'].includes(t.id))state={kind:'released',reason:disposition.get(item.id)};units.push({team:t.id,name,planned,weatherRisk:risk,...state});return state};
  const slot=(station,count,drive=false)=>{for(let i=0;i<count;i++)requirements.push({team:t.id,station,drive:!P().dragTeams.has(t.id)&&drive&&i===0,ordinal:i})};
  let states=[];
  if(t.id==='kaiser'){
   const i=add('Kaisersteinbahn I',itemFor(items,'Kaisersteinbahn I')),ii=add('Kaisersteinbahn II',itemFor(items,'Kaisersteinbahn II'));states=[i,ii];
   if(staffed(i))slot('Talstation',2);if(staffed(i)||staffed(ii))slot('Mittelstation',2,staffed(i));if(staffed(ii))slot('Bergstation',2,true);
  }else if(t.id==='uebung'){
   const lift=add('Übungshanglift',itemFor(items,'Übungshanglift','lift',aliases.uebung)),belt=add('Förderband St. Jakob',itemFor(items,'Übungshang St. Jakob','offer',['förderbandübungshangstjakob','förderbandstjakob']));
   states=[lift,belt];if(staffed(lift))slot('Talstation',1,true);if(staffed(belt))slot('Talstation / Förderband',1);if(staffed(lift))slot('Bergstation',1);
  }else{
   const s=add(t.name,itemFor(items,t.name,'lift',aliases[t.id]||[]),['weltcup','kaiserfels'].includes(t.id));states=[s];if(staffed(s))requirements.push(...A().slotsFor(t));
  }
  if(states.every(s=>s.kind==='home'))excluded.push(t.id);
  else if(states.some(s=>['weather','home','closing'].includes(s.kind)))restricted.push(t.id);
 }
 const result=A().plan(model,day,now,{requirements,excluded,restricted,firstFreeReserve:model.rules?.firstFreeReserve===true});
 const home=model.employees.filter(e=>excluded.includes(e.team)&&A().status(model,e,day,now)==='duty');
 return {...result,live,units,excluded,restricted,home,now,plannedCount:Object.keys(saved).length};
}
// Default preference: maximize a genuine hour away, unless explicitly declined.
function requestAway(model,day,p){
 const v=model.attendance?.lunchRequests?.[day]?.[p.id];return typeof v==='boolean'?v:true;
}
function setLunchRequest(model,day,id,away){
 if(!P().dayOK(day)||!model.attendance||!model.employees.some(p=>p.id===id)||typeof away!=='boolean')throw Error('Ungültiger Pausenwunsch.');
 const next=JSON.parse(JSON.stringify(model));next.attendance.lunchRequests??={};next.attendance.lunchRequests[day]??={};next.attendance.lunchRequests[day][id]=away;return next;
}
const normalTimes=[690,705,720,735,750,765,780],overlap=(a,b,c,d)=>a<d&&c<b;
function lunch(model,day,plan){
 const variants=plan.allowLateLunch?12:6,slots=plan.slots.filter(s=>s.person&&!s.recalled),eligible=new Map();
 const closed=new Set((plan.units||[]).filter(u=>u.kind==='released').map(u=>u.team));
 const region=p=>A().area(p.team),location=p=>P().teamById(p.team)?.name||region(p);
 const pool=plan.reserves.filter(p=>!plan.restricted?.includes(p.team)&&p.role!=='leader');
 for(const slot of slots){
  const area=A().area(slot.team),target=P().teamById(slot.team)?.name||area;
  eligible.set(slot,pool.filter(p=>(region(p)===area||!P().isPatrol(p))&&P().eligible(p,slot,day)).map(p=>({p,travel:p.team===slot.team?5:Math.max(5,A().patrolDistance({area:region(p),location:location(p)},{area,location:target})+3),rank:(region(p)===area?0:4)+(closed.has(p.team)?0:P().isPatrol(p)?2:1)})));
 }
 const away=new Map(slots.map(s=>[s.person.id,requestAway(model,day,s.person)]));
 let best=null,bestScore=Infinity;
 for(let variant=0;variant<variants;variant++){
  const result=lunchCandidate(model,day,plan,variant,eligible,away,pool);
  const score=result.reduce((sum,r)=>sum+(r.uncovered?(r.away?1000000:100000):0)+(r.start>=795?(r.start-780)*10:0)+(r.swap?3:0),0);
  if(score<bestScore){best=result;bestScore=score;}
 }
 return best||[];
}
function lunchCandidate(model,day,plan,variant,eligible,away,pool){
 const times=plan.allowLateLunch?[...normalTimes,795,810,825,840,855,870,885,900]:normalTimes;
 const bookings=new Map(),lunches=new Map(),rows=[],startLoads=new Map();
 const slots=plan.slots.filter(s=>s.person&&!s.recalled),reserves=plan.reserves;
 const old=plan.previousLunch||[],priorMinute=plan.previousMinute??-1,current=plan.live===false?420:plan.live||plan.allowLateLunch?Math.max(420,plan.now?.minute??420):420;
 const byPerson=new Map(old.map(r=>[r.person.id,r])),people=new Map([...slots.map(s=>s.person),...reserves].map(p=>[p.id,p]));
 const isFree=(id,start,end=start+60)=>!(bookings.get(id)||[]).some(b=>overlap(start,end,b.start,b.end))&&(!lunches.has(id)||!overlap(start,end,lunches.get(id),lunches.get(id)+60));
 const book=(id,start,end=start+60)=>bookings.set(id,[...(bookings.get(id)||[]),{start,end}]);
 const canRelieve=(p,start,end)=>isFree(p.id,start,end)&&(lunches.has(p.id)||times.some(a=>a>=current&&!overlap(a,a+60,start,end)&&isFree(p.id,a)));
 const patrolPool=pool.filter(P().isPatrol),patrolAvailable=(p,start,end)=>!P().isPatrol(p)||patrolPool.some(q=>q.id!==p.id&&A().area(q.team)===A().area(p.team)&&isFree(q.id,start,end));
 // Keep a free rescue worker in each region and do not promise a relief
 // currently tied to an unfinished urgent dispatch.
 const urgent=(p,start,end)=>(model.patrolDispatch||[]).some(j=>j.person===p.id&&!j.done&&j.priority<=1&&(!Number.isFinite(j.end)||j.end>start))||(model.patrolJobs||[]).some(j=>j.day===day&&j.person===p.id&&!j.done&&j.priority<=1&&j.start<end&&(!Number.isFinite(j.end)||j.end>start));
 const reserve=(s,t,end=t+60)=>(eligible.get(s)||[]).filter(({p,travel})=>t-travel>=current&&canRelieve(p,t-travel,end+travel)&&patrolAvailable(p,t-travel,end+travel)&&!urgent(p,t-travel,end+travel))
 .sort((a,b)=>a.rank-b.rank||a.travel-b.travel||((variant%3===1)?(bookings.get(a.p.id)||[]).length-(bookings.get(b.p.id)||[]).length:0)||((variant%3===2)?b.p.id.localeCompare(a.p.id):a.p.id.localeCompare(b.p.id)))[0];
 const addMeal=r=>{lunches.set(r.person.id,r.start);if(r.relief)book(r.relief.id,r.travelStart??r.start,r.returnAt??r.end);if(r.swap)book(r.swap.relief.id,r.swap.travelStart??r.start,r.swap.returnAt??r.end);rows.push(r);};
 // Pin completed, running and already dispatched reliefs. If a previously
 // dispatched substitute falls out, never start the away meal without coverage.
 for(const r of old){
  const person=people.get(r.person.id);if(!person)continue;
  if(r.returningUntil>current){rows.push({...r,person});lunches.set(person.id,current);continue;}
  if(!Number.isInteger(r.start))continue;
  const slot=slots.find(s=>s.person.id===person.id),dispatched=r.away&&r.relief&&r.travelStart!=null&&r.travelStart<=current;
  if(r.start>priorMinute&&!dispatched)continue;
  const finished=r.end<=priorMinute||r.end<=current&&r.start<=priorMinute;
  if(!finished){
   if(slot&&(slot.team!==r.team||slot.station!==r.station))continue;
   if(r.away){
    const helper=people.get(r.relief?.id),replacement=people.get(r.swap?.relief?.id);
    const valid=helper&&slot&&P().eligible(helper,slot,day)&&(!r.swap?!slots.some(s=>s.person.id===helper.id):replacement&&slots.some(s=>s.person.id===helper.id)&&!slots.some(s=>s.person.id===replacement.id)&&P().eligible(replacement,slots.find(s=>s.person.id===helper.id),day));
    const alreadyAway=r.start<=priorMinute&&priorMinute<r.end;
    if(!valid){if(alreadyAway){rows.push({person,team:r.team,station:r.station,away:true,uncovered:true,requestedAt:r.requestedAt??r.start,returningUntil:current+5});lunches.set(person.id,current);}continue;}
    if(!alreadyAway&&(urgent(helper,r.travelStart??r.start,r.returnAt??r.end)||r.swap&&urgent(replacement,r.swap.travelStart??r.start,r.swap.returnAt??r.end)))continue;
    if(!isFree(helper.id,r.travelStart??r.start,r.returnAt??r.end)||r.swap&&!isFree(replacement.id,r.swap.travelStart??r.start,r.swap.returnAt??r.end))continue;
    if(!alreadyAway&&(!patrolAvailable(helper,r.travelStart??r.start,r.returnAt??r.end)||r.swap&&!patrolAvailable(replacement,r.swap.travelStart??r.start,r.swap.returnAt??r.end)))continue;
   }
   if(!isFree(person.id,r.start,r.end))continue;
  }
  addMeal({...r,person});
 }
 const requests=slots.filter(s=>!lunches.has(s.person.id)).map(s=>({slot:s,away:away.get(s.person.id)})).sort((a,b)=>(variant>=6?eligible.get(a.slot).length-eligible.get(b.slot).length:0)||Number(b.slot.drive)-Number(a.slot.drive)||(variant%2?b.slot.person.id.localeCompare(a.slot.person.id):a.slot.person.id.localeCompare(b.slot.person.id)));
 for(const r of requests.filter(r=>r.away)){
  const s=r.slot,id=s.person.id,former=byPerson.get(id);let found=false;
  for(const t of times.filter(t=>t>=current).sort((a,b)=>Number(a>=795)-Number(b>=795)||(variant%4===0?(startLoads.get(a)||0)-(startLoads.get(b)||0):0)||a-b)){
   if(!isFree(id,t))continue;
   const requestedAt=former?.requestedAt??(Number.isInteger(former?.start)?former.start:Math.min(t,780));
   const base={person:s.person,team:s.team,station:s.station,start:t,end:t+60,away:true,requestedAt};
   const direct=reserve(s,t);
   if(direct){addMeal({...base,relief:direct.p,travelStart:t-direct.travel,returnAt:t+60+direct.travel});startLoads.set(t,(startLoads.get(t)||0)+1);found=true;break;}
   if(s.drive){
    // Colleague may leave the opposite station only after its substitute
    // has arrived; the driver then travels and the requested meal starts.
    const transfer=5,departure=t-transfer,back=t+60+transfer;
    const options=slots.filter(x=>x.team===s.team&&x.station!==s.station&&!x.drive&&P().eligible(x.person,s,day)&&canRelieve(x.person,departure,back));
    for(const other of options){
     const replacement=reserve(other,departure,back);if(!replacement)continue;
     addMeal({...base,relief:other.person,travelStart:departure,returnAt:back,swap:{station:other.station,relief:replacement.p,travelStart:departure-replacement.travel,start:departure,end:back,returnAt:back+replacement.travel}});
     startLoads.set(t,(startLoads.get(t)||0)+1);found=true;break;
    }
    if(found)break;
   }
  }
  if(!found)rows.push({person:s.person,team:s.team,station:s.station,away:true,uncovered:true,requestedAt:former?.requestedAt??former?.start??690});
 }
 // At-station requests and unassigned reserves still get a time block.
 for(const r of requests.filter(r=>!r.away)){
  const s=r.slot,id=s.person.id,t=times.find(t=>t>=current&&isFree(id,t));
  if(t===undefined){rows.push({person:s.person,team:s.team,station:s.station,away:false,uncovered:true,requestedAt:690});continue;}
  addMeal({person:s.person,team:s.team,station:s.station,start:t,end:t+60,away:false});
 }
 for(const p of reserves){
  if(lunches.has(p.id))continue;
  const t=times.find(t=>t>=current&&isFree(p.id,t)&&!urgent(p,t,t+60)&&( !P().isPatrol(p)||patrolAvailable(p,t,t+60)));
  if(t===undefined){rows.push({person:p,team:P().assignedTeam(model,p,day)||'apprentice',station:'Reserve',away:false,uncovered:true});continue;}
  addMeal({person:p,team:P().assignedTeam(model,p,day)||'apprentice',station:'Reserve',start:t,end:t+60,away:false});
 }
 for(const p of model.employees.filter(e=>['leader','apprentice'].includes(e.role)&&!slots.some(s=>s.person.id===e.id)&&!reserves.some(p=>p.id===e.id)&&A().status(model,e,day,plan.now||{day,minute:1439})==='duty')){
  rows.push({person:p,team:p.role==='leader'?'leader':P().assignedTeam(model,p,day),station:p.role==='leader'?'Betriebsleitung':'Ausbildung',start:720,end:780,away:false,nonStation:true});
 }
 return rows.sort((a,b)=>(a.start??10000)-(b.start??10000)||String(a.team||'').localeCompare(String(b.team||''))||a.person.id.localeCompare(b.person.id));
}
// Employee activity is a snapshot of the current planning model, not attendance telemetry.
const liveLabels={snowWork:'Schneeräumung',patrol:'Pisten- und Rettungsdienst',awaiting:'Wartet / spätere Ankunft',evening:'Abenddienst',travel:'Anfahrt zur Station',staffRide:'Personalfahrt läuft',loading:'Beschickung läuft',garage:'Garagierung läuft',clearing:'Betriebsende / Auslauf',shutdown:'Abstellen / Nachbereitung',station:'Stationsdienst',preparation:'Betriebsvorbereitung',wrapup:'Nachbereitung',relief:'Mittagsablöse',pause:'Mittagspause',weather:'Wetterbereitschaft',reserve:'Ablösereserve',leader:'Betriebsleitung',training:'Ausbildung',check:'Einsatz prüfen',recall:'Notreserve vorgeschlagen',home:'Wetter-Dienstende',off:'Dienstende / noch nicht im Dienst',free:'Dienstfrei',vacation:'Urlaub',sick:'Krank',other:'Dienst'};
const teamName=id=>P().teamById(id)?.name||(id==='leader'?'Betriebsleitung':P().departmentName(id));
function slotUnits(slot,units){
 const own=units.filter(u=>u.team===slot.team);
 if(slot.team==='kaiser'){
  if(slot.station==='Talstation')return own.filter(u=>u.name==='Kaisersteinbahn I');
  if(slot.station==='Bergstation')return own.filter(u=>u.name==='Kaisersteinbahn II');
 }
 if(slot.team==='uebung')return own.filter(u=>slot.station.includes('Förderband')?u.name==='Förderband St. Jakob':u.name==='Übungshanglift');
 return own;
}
// A trainee never fills a required station slot. Find an actual, duty-rostered
// station supervisor (or their qualified relief), preferably in the same area.
const trainingPriority=['kaiser','jaeger','wetter','dorf','dorfbahn','spitz','steinkopf','kaiserfels','weltcup','steinalm','kaiserboden','mulde','hochkopf','scharten','uebung'];
function trainingAssignments(people,plan,pauses,helpers,lunchBy,known,context,settings,now,previousRows=[]){
 const result=new Map(),loads=new Map(),isNow=x=>Number.isInteger(x?.start)&&x.start<=now.minute&&now.minute<x.end;
 const byId=new Map(people.map(p=>[p.id,p]));
 const active=person=>person&&byId.get(person.id)?.status==='duty'&&P().canLiftWork(person,now.day)&&person.role!=='apprentice'&&!isNow(lunchBy.get(person.id));
 const candidates=[];
 for(const slot of plan.slots){
  if(!slot.person||slot.recalled)continue;
  const meal=lunchBy.get(slot.person.id),relieving=helpers.get(slot.person.id)?.some(isNow);
  let supervisor=slot.person;
  if(isNow(meal)&&meal.relief)supervisor=meal.relief;
  else if(relieving){
   const replacement=pauses.find(p=>p.swap&&p.relief?.id===slot.person.id&&isNow(p));
   supervisor=replacement?.swap?.relief||null;
  }
  if(!active(supervisor))continue;
  if(!P().eligible(supervisor,slot,now.day))continue;
  const available=slotUnits(slot,plan.units).map(u=>{
   const item=known.find(k=>k.name===u.name)?.item;
   if(!item||item.type!=='lift'||item.technical_fault||u.planned==='closed'&&u.kind!=='open'||['weather','home','released'].includes(u.kind))return null;
   const h=g.OperationsRules?.effectiveHours(item,context,settings)||{start:540,end:990};
   // During normal closing retain a previously assigned trainee with their crew.
   // Do not move a new trainee to an already closed lift.
   if(now.minute>=h.end)return h.end>h.start&&(u.kind==='open'||/Schließungsgrund nicht eindeutig/.test(u.reason||''))?{u,closingOnly:true}:null;
   if(u.kind==='open')return {u,closingOnly:false};
   // Normal early-morning public closure does not preclude supervised preparation;
   // manually operated special lifts need an actual opening/preparation indication.
   return now.minute<h.start&&u.kind==='unknown'&&/Vor regulärem Betriebsbeginn/.test(u.reason||'')&&
    (item.status==='preparing'||(item.status==='closed'&&!['Weltcup','Kaiserfelsbahn'].includes(u.name)))?{u,closingOnly:false}:null;
  }).filter(Boolean);
  for(const entry of available)candidates.push({team:slot.team,lift:entry.u.name,station:slot.station,supervisorId:supervisor.id,supervisorName:supervisor.name,role:supervisor.role,kind:'station',closingOnly:entry.closingOnly});
 }
 const theory=plan.reserves.filter(p=>!P().isPatrol(p)&&p.role==='machinist'&&active(p)&&!helpers.get(p.id)?.some(isNow)).map(p=>({team:p.team,lift:teamName(p.team),station:'Ausbildung',supervisorId:p.id,supervisorName:p.name,role:p.role,kind:'theory'}));
 const previous=new Map(previousRows.filter(r=>r.training).map(r=>[r.person.id,r.training]));
 for(const person of people.filter(p=>p.role==='apprentice'&&p.status==='duty'&&!plan.slots.some(s=>s.person?.id===p.id)).sort((a,b)=>a.id.localeCompare(b.id))){
  const home=person.assignedTeam,prior=previous.get(person.id);
  const local=candidates.filter(c=>A().area(c.team)===A().area(home)&&(loads.get(c.supervisorId)||0)<2&&(!c.closingOnly||prior?.team===c.team&&prior?.lift===c.lift));
  const priority=c=>{const n=trainingPriority.indexOf(c.team);return n<0?99:n;};
  const rank=c=>prior?.kind==='station'&&c.team===prior.team&&c.station===prior.station?0:prior?.kind==='station'&&c.team===prior.team?1:c.team===home?2:3;
  const best=local.sort((a,b)=>rank(a)-rank(b)||(loads.get(a.supervisorId)||0)-(loads.get(b.supervisorId)||0)||priority(a)-priority(b)||Number(b.role==='machinist')-Number(a.role==='machinist')||a.supervisorId.localeCompare(b.supervisorId))[0]||
   theory.filter(c=>(loads.get(c.supervisorId)||0)<2).sort((a,b)=>(loads.get(a.supervisorId)||0)-(loads.get(b.supervisorId)||0)||a.supervisorId.localeCompare(b.supervisorId))[0];
  if(best){loads.set(best.supervisorId,(loads.get(best.supervisorId)||0)+1);result.set(person.id,{...best,reassigned:best.team!==home});}
 }
 return result;
}
function pisteArea(x){
 const k=String(x.map_key||'').toLowerCase(),n=g.OperationsRules?.pisteKey(x)||String(x.name).match(/^\s*(?:Piste\s*)?(\d+[a-z]?)/i)?.[1];
 // Steineralm/Almspitz transition: Piste 11a belongs to the access from Kaiserstein;
 // 11b/c are the village approaches. Explicit map area takes precedence.
 if(/^(stjakob|st-jakob):/.test(k))return 'St. Jakob';
 if(['8a','11b','11c','12','13','13a','14','15','16','16a','17','18','19','20'].includes(n))return 'St. Jakob';
 if(n||k.startsWith('kaiserstein:'))return 'Kaiserstein';return null;
}
function closureChecks(items,now,report){
 if(now.minute<420||now.minute>=1020)return [];
 return items.filter(x=>x.type==='piste'&&x.status==='closed').map(x=>{
  const area=pisteArea(x);
  const observed=(report?.observations?.[x.id]||[]).some(o=>o.status==='open'&&(!o.at||localDay(o.at)===now.day));
  if(!area||!(now.minute>=540||observed||x.operation_notice))return null;
  return {id:x.id,area,name:x.name};
 }).filter(Boolean);
}
function livePersonnel(model,now,items=[],report=null,settings={},previousRows=[],previous=null){
 if(!P().dayOK(now?.day)||!Number.isInteger(now.minute)||now.minute<0||now.minute>=1440)throw Error('Ungültiger Live-Zeitpunkt.');
 const {day,minute}=now,plan=deployment(model,day,now,items,report,settings),inShift=plan.live;
 const pauses=inShift?lunch(model,day,{...plan,allowLateLunch:true,previousLunch:previous?.lunchPlan,previousMinute:previous?.minute}):[],lunchBy=new Map(pauses.map(r=>[r.person.id,r])),slotsBy=new Map(plan.slots.filter(s=>s.person).map(s=>[s.person.id,s]));
 const helpers=new Map();
 for(const r of pauses.filter(r=>r.relief)){
  const add=(p,station,entry)=>{const a=helpers.get(p.id)||[];a.push({team:r.team,station,forPerson:r.person.name,start:entry.travelStart??r.start,arrive:entry.start??r.start,leave:entry.end??r.end,end:entry.returnAt??r.end});helpers.set(p.id,a);};
  add(r.relief,r.station,r);if(r.swap)add(r.swap.relief,r.swap.station,r.swap);
 }
 const homeIds=new Set(plan.home.map(p=>p.id)),reserves=new Set(plan.reserves.map(p=>p.id));
 const context={...report?.weather,day,hour:Math.floor(minute/60),minute:minute%60};
 const known=planningUnits(items);
 const isNow=x=>Number.isInteger(x?.start)&&x.start<=minute&&minute<x.end;
 const people=P().rows(model,day,{getStatus:(m,e,d)=>A().status(m,e,d,now)});
 const patrolWork=A().patrolJobs(model,day,now,[...slotsBy.keys(),...people.filter(p=>isNow(lunchBy.get(p.id))||helpers.get(p.id)?.some(isNow)).map(p=>p.id)]),closures=closureChecks(items,now,report);
 const assignedChecks=new Set();
 const training=inShift?trainingAssignments(people,plan,pauses,helpers,lunchBy,known,context,settings,now,previousRows):new Map();
 const rows=people.map(person=>{
  const original=person.assignedTeam||(person.role==='leader'?'leader':person.department),slot=slotsBy.get(person.id),meal=lunchBy.get(person.id),reliefs=helpers.get(person.id)||[],activeRelief=reliefs.find(isNow);
  const apprenticeTraining=training.get(person.id);
  const base={person,homeTeam:original,team:apprenticeTraining?.team||slot?.team||original,station:apprenticeTraining?.station||slot?.station||'',detail:'',events:[],kind:'other',mealUncovered:minute<960&&!!meal?.uncovered,...(apprenticeTraining?{training:apprenticeTraining}:{})};
  const done=(kind,detail,more={})=>({...base,kind,label:liveLabels[kind],detail,...more});
  const noLocation=(kind,detail)=>done(kind,detail,{team:original,station:'',events:[],mealUncovered:false});
  const recalled=inShift&&slot?.recalled;
  if(person.status!=='duty'&&!recalled){
   if(person.status==='sick'){const ill=A().illness(model,person,day,now);return noLocation('sick',ill?'Krankmeldung bis '+ill.end:'Krankmeldung');}
   if(person.status==='vacation')return noLocation('vacation','Geplanter Urlaub');
   return noLocation('free','Planmäßiger freier Tag');
  }
  if(!inShift)return noLocation('off',minute<420?'Regulärer Dienst beginnt um 07:00 Uhr.':'Regulärer Dienst beendet.');
  if(homeIds.has(person.id))return noLocation('home','Wetterbedingtes Dienstende ab 14:00 Uhr laut beobachtetem Betriebsverlauf.');
  base.events=reliefs.map(r=>({start:r.start,end:r.end,kind:'relief',label:'Ablöse mit Anfahrt '+teamName(r.team)+' · '+r.station,team:r.team}));
  if(Number.isInteger(meal?.start))base.events.push({start:meal.start,end:meal.end,kind:'pause',label:meal.away?'Mittagspause abseits Station':meal.nonStation||meal.station==='Reserve'?'Mittagspause':'Pause an der Station'});
  base.events=base.events.filter(e=>e.end>minute).sort((a,b)=>a.start-b.start);
  if(recalled)return done('recall','Einsatz am ersten freien Tag nur vorgeschlagen; noch nicht als Dienst bestätigt.');
  if(activeRelief){
   if(minute<activeRelief.arrive||minute>=activeRelief.leave)return done('travel',minute<activeRelief.arrive?'Auf dem Weg zur Mittagsablöse.':'Rückweg nach Mittagsablöse.',{team:activeRelief.team,station:activeRelief.station,assignmentLabel:teamName(activeRelief.team)+' · '+activeRelief.station,until:minute<activeRelief.arrive?activeRelief.arrive:activeRelief.end});
   return done('relief','Löst '+activeRelief.forPerson+' ab.',{team:activeRelief.team,station:activeRelief.station,until:activeRelief.leave});
  }
  if(meal?.returningUntil>minute)return done('travel','Kehrt zur Station zurück – Ablöse ausgefallen.',{until:meal.returningUntil});
  if(isNow(meal))return done('pause',meal.away?'Geplante Pause abseits der Station':meal.station==='Reserve'||meal.nonStation?'Geplantes Pausenfenster':'Geplantes Pausenfenster an der Station',{until:meal.end,...(meal.away||meal.nonStation||meal.station==='Reserve'?{station:'',assignmentLabel:meal.away?'Pause abseits Station · Ort nicht erfasst':'Pause · Ort nicht erfasst'}:{})});
  if(slot&&meal?.away&&minute>=meal.requestedAt&&(meal.uncovered||minute<meal.start)&&minute<meal.requestedAt+60)return done('pause','Pause an der Station – wartet auf die Mittagsablöse, bleibt einsatzbereit.',{until:Math.min(meal.start??1440,meal.requestedAt+60),mealWaiting:true});
  if(person.role==='leader'&&!slot)return done('leader','Zuständig für '+(person.units||[]).join(' · '),{team:'leader',station:''});
  if(person.role==='apprentice'&&!slot){
   if(apprenticeTraining){
    const t=apprenticeTraining,why=t.reassigned?(t.kind==='theory'?'Heute keine geeignete Ausbildungsstation im Gebiet verfügbar. ':'Vorübergehender Ausbildungswechsel von '+teamName(original)+'. '):'';
    return done('training',why+'Betreuung: '+t.supervisorName+(P().canLiftWork(person,day)?' · Begleitete Ausbildung (selbstständiger Stationsdienst bei passender Qualifikation möglich).':' · keine selbstständige Stationsbesetzung.'),{assignmentLabel:t.lift+' · '+t.station+' · '+(t.kind==='theory'?'Theorieausbildung':'Ausbildung')});
   }
   const states=plan.units.filter(u=>u.team===original);
   if(states.length&&states.every(u=>u.kind==='home'))return noLocation('home','Wetterbedingtes Dienstende – keine betreute Alternative verfügbar.');
   if(states.some(u=>u.kind==='weather')&&!states.some(u=>u.kind==='open'))return done('weather','Ausbildungsteam in Wetterbereitschaft – keine betreute Alternativstation verfügbar.',{station:''});
   return done(P().canLiftWork(person,day)?'reserve':'check',P().canLiftWork(person,day)?'Eingewiesene volljährige Auszubildende – für eine passende Stationsbesetzung verfügbar.':'Keine geeignete Station mit verfügbarer Betreuung – Ausbildungseinsatz bitte prüfen, kein Alleindienst.',{station:''});
  }
  if(slot){
   const states=slotUnits(slot,plan.units).filter(u=>!['released','home'].includes(u.kind)),weather=states.some(u=>u.kind==='weather'),opening=states.some(u=>u.kind==='open');
   if(weather&&!opening)return done('weather','Anlage wetterbedingt unterbrochen; Bereitschaft an der zugeteilten Station.');
   const hours=states.map(u=>known.find(x=>x.name===u.name)?.item).filter(Boolean).map(x=>g.OperationsRules?.effectiveHours(x,context,settings)).filter(Boolean);
   if(hours.length&&minute<Math.min(...hours.map(h=>h.start))&&states.every(u=>u.kind==='open'||/Vor regulärem Betriebsbeginn/.test(u.reason||'')))return done('preparation','Vor der geplanten Öffnungszeit.');
   if(hours.length&&minute>=Math.max(...hours.map(h=>h.end))&&states.every(u=>u.kind==='open'||/Schließungsgrund nicht eindeutig/.test(u.reason||'')))return done('wrapup','Nachbereitung nach Betriebsschluss.');
   if(!opening)return done('check',states.map(u=>u.reason).filter(Boolean).join(' · ')||'Stationsbesetzung vorgesehen, Betriebslage nicht eindeutig.');
   return done('station',(person.role==='leader'?'Krankheitsvertretung · ':person.role==='apprentice'?'Selbstständiger Stationsdienst · ':P().isPatrol(person)?'Personalvertretung · ':'')+(slot.drive?'Antriebsstation · qualifiziert':'Zugewiesener Stationsdienst'));
  }
  if(P().isPatrol(person)){
   const job=patrolWork.find(j=>j.person===person.id),area=A().area(person.team);
   if(job)return done('patrol',({rescue:'Rettungseinsatz / Erste Hilfe',helicopter:'Hubschraubereinsatz – Piste sperren und Einsatzleitung informieren',secure:'Absperrungen und Sicherung',control:'Kontrollfahrt',support:'Unterstützung'})[job.type]+' · '+job.location,{assignmentLabel:area+' · '+job.location,patrolTask:job});
   
   const shift=minute<540?'Morgendliche Kontrollfahrt · Markierungen, Netze und Schilder prüfen':minute>=960?'Pistenabschlusskontrolle · Absperrungen prüfen':minute>=690&&minute<840?'Für Ablösen und Pistenaufträge verfügbar':'Kontrollfahrten, Schneeräumung und Unterstützung nach Bedarf';
   return done('patrol',shift,{assignmentLabel:area+' · Pisten- und Rettungsdienst'});
  }
  if(reserves.has(person.id)){
   if(plan.restricted.includes(person.team))return done('weather','Gebundene Bereitschaft an der eigenen Anlage.',{station:''});
   return done('reserve',person.team==='zentrale'?'Qualifizierte Reserve in der Talzentrale.':'Für Stationsbesetzung und Ablösen verfügbar.',{station:''});
  }
  return done('other','Regulärer Dienst.',{station:''});
 });
 return {rows,plan,now,patrolWork,closures,pauses};
}
g.OperationsStaffing={pisteArea,unitState,deployment,requestAway,setLunchRequest,lunch,planningModes,planningUnits,plannedUnits,planMode,baseMode,seasonLimit,setPreplan,seasonPatterns,setSeasonPlan,operationalClosure,weatherRisk,forecastDisposition,closureChecks,livePersonnel,liveLabels};
})(globalThis);
