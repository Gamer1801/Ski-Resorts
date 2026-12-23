(function(g){
'use strict';
const P=()=>g.OperationsPersonnel,A=()=>g.OperationsAttendance;
const norm=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const aliases={weltcup:['weltcup','weltcuplift'],uebung:['übungshang','übungshanglift']};
const itemFor=(items,name,type='lift',alias=[])=>{const list=items.filter(x=>x.type===type&&[norm(name),...alias].includes(norm(x.name)));return list.length===1?list[0]:null};
const weatherRE=/wetter|wind|sturm|gewitter|sicht|vereis|schnee/i;
const businessRE=/geringe nachfrage|betriebliche gründe|betriebliche abhängigkeit|nebensaison|kein bedarf|betriebsbedingt/i;
const localDay=t=>Number.isFinite(Date.parse(t))?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna'}).format(new Date(t)):'';
function unitState(item,now,report,settings,{manual=false}={}){
 if(!item)return {kind:'unknown',reason:'Anlage nicht eindeutig in der Datenbank gefunden – Personal vorhalten'};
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
 const localMinute=t=>{const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Vienna',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(t));return Number(parts.find(p=>p.type==='hour').value)*60+Number(parts.find(p=>p.type==='minute').value);};
 const observedFromStart=obs.some(o=>localMinute(o.at)<=hours.start+15);
 let wind=false;
 if(fresh&&report?.weather&&g.OperationsRules&&Object.hasOwn(g.OperationsRules.lifts,item.name)&&Number.isFinite(report.weather.gust)){
  const w=g.OperationsRules.wind(item.name,report.weather,settings);
  wind=w.bad||report.weather.code>=95||settings.extreme===true;
 }
 if(!item.technical_fault&&(weatherRE.test(reason)||wind)){
  if(now.minute>=840&&haveObservation&&observedFromStart&&!opened&&fresh&&['closed','preparing'].includes(item.status))return {kind:'home',reason:'Wetterbedingt bis 14:00 ohne beobachtete Öffnung – Dienstende im Modell'};
  return {kind:'weather',reason:opened?'Wetterunterbrechung nach Öffnung – Bereitschaft bleibt':'Wetterbereitschaft'+(now.minute<840?' bis 14:00 Uhr':' (Öffnungsverlauf nicht eindeutig/Anlage in Vorbereitung)')};
 }
 if(item.technical_fault)return {kind:'unknown',reason:'Technische Störung – Personal vorhalten'};
 if(now.minute<hours.start)return {kind:'unknown',reason:'Vor regulärem Betriebsbeginn – Personal vorhalten'};
 if(item.status==='closed'&&(businessRE.test(reason)||(manual&&now.minute<hours.end&&!notice&&!rec)))return {kind:'released',reason:reason||'Manuell geführte Anlage geschlossen – Reserve verfügbar'};
 return {kind:'unknown',reason:item.status==='preparing'?'Anlage in Vorbereitung – Personal vorhalten':'Schließungsgrund nicht eindeutig – Personal vorhalten'};
}
const staffed=s=>!['released','home'].includes(s.kind);
function deployment(model,day,now,items=[],report=null,settings={}){
 const live=day===now.day&&now.minute>=420&&now.minute<1020;
 const units=[],requirements=[],excluded=[],restricted=[];
 for(const t of P().teams.filter(t=>!t.planned&&!t.support)){
  const add=(name,item,manual=false)=>{const s=live?unitState(item,now,report,settings,{manual}):{kind:'forecast',reason:'Vollbetriebsannahme'};units.push({team:t.id,name,...s});return s};
  const slot=(station,count,drive=false)=>{for(let i=0;i<count;i++)requirements.push({team:t.id,station,drive:drive&&i===0,ordinal:i})};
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
  else if(states.some(s=>['weather','home'].includes(s.kind)))restricted.push(t.id);
 }
 const result=A().plan(model,day,now,{requirements,excluded,restricted,firstFreeReserve:model.rules?.firstFreeReserve===true});
 const home=model.employees.filter(e=>excluded.includes(e.team)&&A().status(model,e,day,now)==='duty');
 return {...result,live,units,excluded,restricted,home,now};
}
// Lunch is an explicit 60-minute block, only 11:30–14:00.
// Default fictional requests are deterministic; user may override for any date/person.
function requestAway(model,day,p){
 const v=model.attendance?.lunchRequests?.[day]?.[p.id];if(typeof v==='boolean')return v;
 let h=2166136261;for(const c of (model.attendance?.seed||'')+day+p.id){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return (h>>>0)%100<28;
}
function setLunchRequest(model,day,id,away){
 if(!P().dayOK(day)||!model.attendance||!model.employees.some(p=>p.id===id)||typeof away!=='boolean')throw Error('Ungültiger Pausenwunsch.');
 const next=JSON.parse(JSON.stringify(model));next.attendance.lunchRequests??={};next.attendance.lunchRequests[day]??={};next.attendance.lunchRequests[day][id]=away;return next;
}
const times=[690,720,750,780],overlap=(a,b)=>a<b+60&&b<a+60;
function lunch(model,day,plan){
 const bookings=new Map(),lunches=new Map(),rows=[],startLoads=new Map();
 const slots=plan.slots.filter(s=>s.person),reserves=plan.reserves;
  const isFree=(id,t)=>!(bookings.get(id)||[]).some(b=>overlap(b,t))&&(!lunches.has(id)||!overlap(lunches.get(id),t));
 const canRelieve=(p,t)=>isFree(p.id,t)&&(lunches.has(p.id)||times.some(a=>!overlap(a,t)&&isFree(p.id,a)));
 const book=(id,t)=>bookings.set(id,[...(bookings.get(id)||[]),t]);
 const rank=(p,s)=>p.team===s.team?0:A().area(p.team)===A().area(s.team)?1:p.team==='zentrale'?2:3;
 const allowed=(p,s)=>!plan.restricted?.includes(p.team)||p.team===s.team;
 const reserve=(s,t)=>reserves.filter(p=>allowed(p,s)&&(!s.drive||p.role==='machinist')&&canRelieve(p,t)).sort((a,b)=>rank(a,s)-rank(b,s)||a.id.localeCompare(b.id))[0];
 const requests=slots.map(s=>({slot:s,away:requestAway(model,day,s.person)})).sort((a,b)=>Number(b.slot.drive)-Number(a.slot.drive)||a.slot.person.id.localeCompare(b.slot.person.id));
 for(const r of requests.filter(r=>r.away)){
  const s=r.slot,id=s.person.id;let found=false;
  for(const t of times.slice().sort((a,b)=>(startLoads.get(a)||0)-(startLoads.get(b)||0)||a-b)){
   if(!isFree(id,t))continue;
   const direct=reserve(s,t);
   if(direct){book(direct.id,t);lunches.set(id,t);startLoads.set(t,(startLoads.get(t)||0)+1);rows.push({person:s.person,team:s.team,station:s.station,start:t,end:t+60,away:true,relief:direct});found=true;break;}
   if(s.drive){
    // A qualified colleague on the other station may travel up only if their own
    // station is simultaneously covered by another qualified available employee.
    const options=slots.filter(x=>x.team===s.team&&x.station!==s.station&&!x.drive&&x.person.role==='machinist'&&canRelieve(x.person,t));
    for(const other of options){
     const replacement=reserve(other,t);if(!replacement)continue;
     book(other.person.id,t);book(replacement.id,t);lunches.set(id,t);startLoads.set(t,(startLoads.get(t)||0)+1);
     rows.push({person:s.person,team:s.team,station:s.station,start:t,end:t+60,away:true,relief:other.person,swap:{station:other.station,relief:replacement}});
     found=true;break;
    }
    if(found)break;
   }
  }
  if(!found)rows.push({person:s.person,team:s.team,station:s.station,away:true,uncovered:true});
 }
 // On-station meals need no substitute, but can't overlap an assigned relief.
 for(const r of requests.filter(r=>!r.away)){
  const s=r.slot,id=s.person.id,t=times.find(t=>isFree(id,t));
  if(t===undefined){rows.push({person:s.person,team:s.team,station:s.station,away:false,uncovered:true});continue;}
  lunches.set(id,t);rows.push({person:s.person,team:s.team,station:s.station,start:t,end:t+60,away:false});
 }
 for(const p of reserves){
  const t=times.find(t=>isFree(p.id,t));
  if(t===undefined){rows.push({person:p,team:p.team,station:'Reserve',away:false,uncovered:true});continue;}
  lunches.set(p.id,t);rows.push({person:p,team:p.team,station:'Reserve',start:t,end:t+60,away:false});
 }
 for(const p of model.employees.filter(e=>['leader','apprentice'].includes(e.role)&&A().status(model,e,day,plan.now||{day,minute:1439})==='duty')){
  rows.push({person:p,team:p.role==='leader'?'leader':P().assignedTeam(model,p,day),station:p.role==='leader'?'Betriebsleitung':'Ausbildung',start:720,end:780,away:false,nonStation:true});
 }
 return rows.sort((a,b)=>(a.start??10000)-(b.start??10000)||a.team.localeCompare(b.team)||a.person.id.localeCompare(b.person.id));
}
g.OperationsStaffing={unitState,deployment,requestAway,setLunchRequest,lunch};
})(globalThis);
