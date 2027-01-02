(function(g){
'use strict';
// Internal fictional staffing simulation. No writes to resort status.
const P=()=>g.OperationsPersonnel;
const copy=x=>JSON.parse(JSON.stringify(x));
const ranges=s=>String(s?.demandProfile?.holidays||'').split(/\n/).map(x=>x.trim()).filter(Boolean).map(x=>{
 const [a,b=a,...extra]=x.split(/\s+bis\s+/);
 if(extra.length||!P().dayOK(a)||!P().dayOK(b)||b<a)throw Error('Ferienkalender enthält ungültige Datumsangaben.');
 return {start:a,end:b};
});
const inRange=(d,a,b)=>a<=d&&d<=b;
const overlap=(a,b,c,d)=>a<=d&&c<=b;
const holiday=(s,day)=>ranges(s).some(r=>inRange(day,r.start,r.end));
function holidayState(s,day){try{return {blocked:holiday(s,day),configured:ranges(s).length>0}}catch(e){return {blocked:true,configured:false,error:e.message}}}
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0)/4294967296;}
function upgrade(model,day,seed){
 if(!model||!P().dayOK(day))throw Error('Personalstamm oder Datum fehlt.');
 if(model.attendance)return copy(model);
 const p=copy(model), names=new Set(p.employees.map(e=>e.name));
 for(const e of p.employees)e.gender=P().female.includes(e.name.split(' ')[0])?'female':'male';
 // Only change fictional names; IDs, assignments, qualifications and contract dates never change.
 const women=p.employees.filter(e=>e.gender==='female'), target=Math.ceil(p.employees.length/3);
 let n=0;
 for(const e of women.filter((_,i)=>i%3===2).concat(women.filter((_,i)=>i%3!==2)).slice(0,Math.max(0,women.length-target))){
  names.delete(e.name);const surname=e.name.split(' ').slice(1).join(' ');let name;
  do{name=P().male[n++%P().male.length]+' '+surname+(n>P().male.length*2?' '+n:'')}while(names.has(name));
  e.name=name;e.gender='male';names.add(name);
 }
 p.attendance={since:day,seed:String(seed??Math.random()),next:1,leaves:[],manualSick:[],vacationRuns:[]};
 return p;
}
const entries=(m,key)=>m.attendance?.[key]||[];
const current=(m,key,p,d)=>entries(m,key).find(e=>!e.cancelled&&e.person===p.id&&inRange(d,e.start,e.end));
function autoOnset(m,p,d){
 if(!m.attendance||d<m.attendance.since||P().teamById(p.team)?.planned||P().duty(m,p,d)!=='duty'||current(m,'leaves',p,d))return null;
 const h=key=>hash(m.attendance.seed+'|'+p.id+'|'+d+'|'+key);
 if(h('ill')>=.009)return null;
 const minute=h('when')<.76?390:540+Math.floor(h('minute')*331);
 const span=1+Math.floor(h('span')*4);
 return {person:p.id,start:d,end:P().nextDay(d,span-1),minute,source:'auto'};
}
function illness(m,p,day,now={day,minute:1439}){
 const manual=current(m,'manualSick',p,day);if(manual)return manual;
 if(!m.attendance)return null;
 for(let i=3;i>=0;i--){
  const start=P().nextDay(day,-i);
  if(start>now.day)continue;
  const e=autoOnset(m,p,start);
  if(e&&e.end>=day&&(start<now.day||e.minute<=now.minute))return e;
 }
 return null;
}
function status(m,p,d,now,simulate=true){
 const base=P().duty(m,p,d);if(base!=='duty')return base;
 if(current(m,'manualSick',p,d)||(simulate&&illness(m,p,d,now)))return 'sick';
 return current(m,'leaves',p,d)?'vacation':'duty';
}
const stJakob=new Set(['steinalm','dorf','dorfbahn','spitz','steinkopf','hochkopf','scharten','uebung']);
const area=t=>t==='zentrale'?'Talzentrale':stJakob.has(t)||t==='patrol-jakob'?'St. Jakob':'Kaiserstein';
function slotsFor(t){
 const slots=[];
 for(const [station,count] of t.stations){
  let drive=t.id==='kaiser'?['Mittelstation','Bergstation'].includes(station):t.drive===station||(t.id==='uebung'&&station.startsWith('Talstation'));
  for(let i=0;i<count;i++)slots.push({team:t.id,station,drive:!P().dragTeams.has(t.id)&&drive&&i===0,ordinal:i});
 }
 return slots;
}
// First staff all drive stations with machinists, then all other stations.
// Keep home assignments first; transfers use available reserves only.
function plan(m,day,now={day,minute:1439},{simulate=true,released=[],requirements=null,excluded=[],restricted=[],firstFreeReserve=false}={}){
 const all=m.employees.filter(p=>P().canLiftWork(p,day)&&!P().teamById(p.team)?.planned&&status(m,p,day,now,simulate)==='duty'&&!excluded.includes(p.team));
 const assignedJobs=new Set(patrolJobs(m,day,now).filter(j=>j.priority<=1).map(j=>j.person));
 const available=p=>!P().isPatrol(p)||!assignedJobs.has(p.id);
 const employees=all.filter(p=>p.role!=='leader'&&available(p));
 const regular=employees.filter(p=>!P().isPatrol(p)),patrol=employees.filter(P().isPatrol);
 const slots=(requirements?requirements.map(s=>({...s})):P().teams.filter(t=>!t.support&&!t.planned&&!released.includes(t.id)).flatMap(slotsFor)).map(s=>({...s,drive:s.drive&&!P().dragTeams.has(s.team)}));
 const used=new Set(),recalled=[];
 const homeTeam=p=>P().assignedTeam(m,p,day);
 const pick=(slot,scope,pool)=>{
  const choices=pool.filter(p=>!used.has(p.id)&&P().eligible(p,slot,day)&&(scope==='home'?homeTeam(p)===slot.team:true)&&(!slot.ownOnly||homeTeam(p)===slot.team)&&(!restricted.includes(p.team)||p.team===slot.team));
  const score=p=>(homeTeam(p)===slot.team?0:area(homeTeam(p))===area(slot.team)?100:200)+(p.home===slot.station||p.home==='Talstation'&&slot.station.startsWith('Talstation')?0:p.home==='Wechselbesetzung'?3:7)+(!slot.drive&&p.role==='machinist'?10:0)+(p.role==='apprentice'?1:0)+(slot.drive&&p.leadLift&&(p.home===slot.station||p.home==='Wechselbesetzung')&&homeTeam(p)===slot.team?-10:0);
  choices.sort((a,b)=>score(a)-score(b)||a.id.localeCompare(b.id));
  const p=choices[0];if(p){slot.person=p;used.add(p.id);}
 };
 for(const drive of [true,false]){
  const list=slots.filter(s=>s.drive===drive);
  for(const s of list)pick(s,'home',regular);
  for(const s of list)if(!s.person)pick(s,'all',regular);
 }
 // Patrol is secondary cover; retain one unassigned patrol worker per region
 // when possible. A rescue/urgent task takes precedence over routine transfers.
 for(const s of slots.filter(s=>!s.person)){
  const pool=patrol.filter(p=>patrol.filter(x=>area(x.team)===area(p.team)&&!used.has(x.id)).length>1);
  pick(s,'all',pool);
 }
 const sick=m.employees.some(p=>!P().isPatrol(p)&&p.role!=='leader'&&status(m,p,day,now,simulate)==='sick');
 if(sick)for(const s of slots.filter(s=>!s.person)){
  const leaders=all.filter(p=>p.role==='leader'&&all.filter(x=>x.role==='leader'&&!used.has(x.id)).length>1);
  pick(s,'all',leaders);
 }
 // Optional recall remains a proposal, never a confirmed assignment.
 if(firstFreeReserve){
  const pool=m.employees.filter(p=>P().canLiftWork(p,day)&&p.role!=='leader'&&!P().isPatrol(p)&&P().firstFree(m,p,day)&&!excluded.includes(p.team)&&!current(m,'leaves',p,day)&&!illness(m,p,day,now));
  for(const s of slots.filter(s=>!s.person).sort((a,b)=>Number(b.drive)-Number(a.drive))){pick(s,'all',pool);if(s.person){s.recalled=true;recalled.push(s);}}
 }
 return {slots,recalled,missing:slots.filter(s=>!s.person),transfers:slots.filter(s=>s.person&&homeTeam(s.person)!==s.team),reserves:employees.filter(p=>!used.has(p.id)),required:slots.length,covered:used.size};
}
// Explicit operational tasks are persisted in the private personnel model.
// Approximate route centres extracted from the user's existing SVG map.
const patrolMap={"Piste 6b":[1001.5,287.8],"Piste 10":[843.4,188.6],"Piste 1a":[912.4,287.8],"Piste 3":[1015.6,388.8],"Piste 3a":[1067.8,350.4],"Piste 4":[852.5,378.7],"Piste 2":[989.7,455.6],"Piste 2b":[904,365.4],"Piste 6a":[897.6,203.3],"Piste 7":[762.5,314.0],"Piste 9":[767.6,264.2],"Piste 5":[789.0,353.6],"Piste 6":[943.0,274.1],"Piste 8":[663.0,268.1],"Piste 8a":[665,285.9],"8a - Steineralm":[665,285.9],"Piste 9a":[719.7,238.7],"Piste 9b":[746.3,254.3],"Piste 11c":[506.3,443.4],"Piste 11b":[535,460],"Piste 11a":[570.7,312.7],"Piste 11":[646.7,270.7],"Piste 16a":[492.9,300.5],"Piste 13a":[520.1,331.7],"Piste 17":[492.9,209.3],"Piste 15":[491.5,198.7],"Piste 16":[502.9,222.8],"Piste 13":[530.0,206.7],"Piste 12":[622.3,257.2],"Piste 14":[539.6,191.4],"Piste 19":[459.0,208.3],"Piste 18":[433.2,238.2],"Piste 20":[415.7,520.0],"Piste 1":[965.8,305.1],"Dorfalmbahn":[508.9,452.0],"Dorfbahn St. Jakob":[573,423],"Spitzalmbahn":[537.2,274.1],"Steinalmlift":[602.2,311.0],"Wettersteinbahn":[716.8,309.7],"Jägerwaldbahn":[883.1,328.6],"Kaisersteinbahn I":[1107.3,412.6],"Kaisersteinbahn II":[948.6,234.8],"Kaiserbodenlift":[828.6,285.4],"Muldenlift":[766.0,269.7],"Steinkopfbahn":[477.6,239.0],"Hochkopflift":[399.8,280.0],"Schartenlift":[537.9,185.0],"Übungshang":[407.3,524.1]};
function patrolDistance(pos,job){
 if(pos?.location===job.location)return 0;
 const point=name=>{const key=String(name||'').match(/(?:^|\b)Piste\s+(\d+[a-z]?)/i)?.[1];return patrolMap[name]||patrolMap['Piste '+key]||patrolMap[String(name||'').replace('Übungshanglift','Übungshang')];};
 const a=point(pos?.location),b=point(job.location);
 if(a&&b&&pos?.area===job.area)return Math.max(2,Math.min(18,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/24)));
 return pos?.area===job.area?7:10;
}
function patrolJobs(m,day,now,busyIds=[]){
 const jobs=(m.patrolJobs||[]).filter(j=>j.day===day&&!j.done&&j.start<=now.minute).sort((a,b)=>a.priority-b.priority||a.start-b.start||a.id.localeCompare(b.id));
 const pool=now.minute>=420&&now.minute<1020?m.employees.filter(p=>P().isPatrol(p)&&status(m,p,day,now)==='duty'):[],busy=new Set(busyIds);
 const used=new Set();
 return jobs.map(j=>{
  const previous=m.patrolDispatch?.find(x=>x.id===j.id)?.person;
  const distance=p=>patrolDistance(m.patrolLocations?.[p.id],j);
  const p=pool.filter(p=>area(p.team)===j.area&&!used.has(p.id)&&!busy.has(p.id)).sort((a,b)=>Number(b.id===previous)-Number(a.id===previous)||distance(a)-distance(b)||a.id.localeCompare(b.id))[0];
  if(p)used.add(p.id);return {...j,person:p?.id||null,name:p?.name||'Noch nicht besetzt',travelMinutes:p?distance(p):null};
 });
}
function addPatrolJob(m,day,minute,areaName,type,location){
 if(!P().dayOK(day)||!Number.isInteger(minute)||minute<0||minute>=1440||!['Kaiserstein','St. Jakob'].includes(areaName)||!['rescue','helicopter','secure','control','support'].includes(type)||!String(location||'').trim())throw Error('Bitte Einsatzart, Gebiet und Ort angeben.');
 const n=copy(m);n.patrolJobs??=[];n.patrolSequence=(n.patrolSequence||0)+1;
 n.patrolJobs.push({id:'PD-'+n.patrolSequence,day,start:minute,area:areaName,type,location:String(location).trim().slice(0,120),priority:{rescue:0,helicopter:0,secure:1,control:2,support:3}[type],done:false});return n;
}
function finishPatrolJob(m,id){const n=copy(m),j=n.patrolJobs?.find(j=>j.id===id&&!j.done);if(!j)throw Error('Auftrag nicht gefunden.');j.done=true;return n;}
function requireModel(m){if(!m?.attendance)throw Error('Personalaktualisierung zuerst durchführen.');}
function employee(m,id){const p=m.employees.find(x=>x.id===id);if(!p)throw Error('Mitarbeiter nicht vorhanden.');if(P().teamById(p.team)?.planned)throw Error('Geplante Erweiterungen sind nicht im aktiven Personalplan.');return p;}
function interval(p,a,b){
 if(!P().dayOK(a)||!P().dayOK(b)||a>b||(Date.parse(b)-Date.parse(a))/86400000>60)throw Error('Bitte gültigen Zeitraum bis maximal 61 Kalendertage eingeben.');
 if(!P().active(p,a)||!P().active(p,b))throw Error('Zeitraum liegt außerhalb des Arbeitsvertrags.');
}
function checkCalendar(settings,a,b,m){
 const r=ranges(settings);
 if(!r.length)throw Error('Bitte zuerst die Ferien- und Feiertagszeiträume hinterlegen.');
 for(const season of [...(settings.seasons||[]).filter(s=>s.type==='winter'),...m.hirings])if(overlap(a,b,season.start,season.end)&&!r.some(x=>overlap(x.start,x.end,season.start,season.end)))throw Error('Für diese Wintersaison fehlen Ferienzeiträume.');
 if(r.some(x=>overlap(a,b,x.start,x.end)))throw Error('Urlaubssperre: Der Zeitraum überschneidet sich mit Ferien oder Feiertagen.');
}
function nextEntry(m,key,e){const a={id:'A-'+m.attendance.next++,...e};m.attendance[key].push(a);return a;}
function canCover(m,d){
 return !plan(m,d,{day:d,minute:0},{simulate:false}).missing.length&&m.employees.filter(p=>p.role==='leader'&&status(m,p,d,undefined,false)==='duty').length>=3;
}
const annualBudget=m=>Number.isInteger(m.attendance?.annualLeave)&&m.attendance.annualLeave>=0&&m.attendance.annualLeave<=60?m.attendance.annualLeave:24;
function leaveAccount(m,p,day){
 if(!P().dayOK(day))throw Error('Ungültiges Kontodatum.');
 const seasonal=p.employment==='seasonal',year=day.slice(0,4);
 const start=seasonal?p.start:year+'-01-01',end=seasonal?p.end:year+'-12-31';
 const budget=seasonal?Math.round(annualBudget(m)*(1+(Date.parse(end)-Date.parse(start))/86400000)/365):annualBudget(m);
 let consumed=0,booked=0;
 for(const e of entries(m,'leaves').filter(e=>!e.cancelled&&e.person===p.id&&overlap(e.start,e.end,start,end))){
  const from=e.start>start?e.start:start,to=e.end<end?e.end:end;
  for(let d=from;d<=to;d=P().nextDay(d)){
   if(P().duty(m,p,d)!=='duty'||current(m,'manualSick',p,d))continue;
   if(d<day)consumed++;else booked++;
  }
 }
 return {start,end,budget,consumed,booked,remaining:budget-consumed-booked};
}
function setAnnualBudget(m,n,day){
 requireModel(m);if(!Number.isInteger(n)||n<0||n>60)throw Error('Bitte 0 bis 60 Urlaubstage eingeben.');
 const next=copy(m);next.attendance.annualLeave=n;return next;
}
function addLeave(m,s,id,a,b,{source='manual',today=a}={}){
 requireModel(m);const p=employee(m,id);interval(p,a,b);
 if(a<today)throw Error('Urlaub kann nur ab heute eingetragen werden.');
 checkCalendar(s,a,b,m);
 if(entries(m,'leaves').some(e=>!e.cancelled&&e.person===id&&overlap(a,b,e.start,e.end)))throw Error('Urlaub überschneidet sich mit bestehendem Urlaub.');
 if(entries(m,'manualSick').some(e=>!e.cancelled&&e.person===id&&overlap(a,b,e.start,e.end)))throw Error('Es liegt bereits eine Krankmeldung vor.');
 const workdays=[];for(let d=a;d<=b;d=P().nextDay(d))if(P().duty(m,p,d)==='duty')workdays.push(d);
 if(!workdays.length)throw Error('Im Zeitraum liegen nur freie Tage.');
 const n=copy(m);nextEntry(n,'leaves',{person:id,start:a,end:b,source});
 const periods=p.employment==='seasonal'?[a]:[...new Set(workdays.map(d=>d.slice(0,4)+'-01-01'))];
 for(const d of periods)if(leaveAccount(n,p,d).remaining<0)throw Error('Zu wenig Resturlaub für diesen Zeitraum.');
 for(const d of workdays)if(!canCover(n,d))throw Error('Urlaub nicht möglich: Mindestbesetzung am '+d+' kann nicht gewährleistet werden.');
 return n;
}
function addSick(m,id,a,b,minute=390,today=a){
 requireModel(m);const p=employee(m,id);interval(p,a,b);
 if(a<today)throw Error('Krankmeldung nur ab heute eintragen.');
 if(!Number.isInteger(minute)||minute<0||minute>1439)throw Error('Uhrzeit ungültig.');
 if(entries(m,'manualSick').some(e=>!e.cancelled&&e.person===id&&overlap(a,b,e.start,e.end)))throw Error('Bereits eine Krankmeldung im Zeitraum.');
 const n=copy(m);nextEntry(n,'manualSick',{person:id,start:a,end:b,source:'manual',minute});return n;
}
function cancel(m,id){
 requireModel(m);const n=copy(m);const e=[...n.attendance.leaves,...n.attendance.manualSick].find(x=>x.id===id&&!x.cancelled);
 if(!e)throw Error('Abwesenheit nicht gefunden.');e.cancelled=true;return n;
}
function autoLeave(m,s,season,today){
 requireModel(m);if(!P().seasonOK(season))throw Error('Wintersaison fehlt.');
 if(!ranges(s).some(r=>overlap(r.start,r.end,season.start,season.end)))throw Error('Für diese Wintersaison sind keine Ferienzeiträume hinterlegt.');
 const previous=entries(m,'vacationRuns').find(r=>r.start===season.start);
 let n=copy(m),count=0,unplanned=[];
 const employees=n.employees.filter(p=>!P().teamById(p.team)?.planned&&P().active(p,season.end)&&!entries(n,'leaves').some(e=>!e.cancelled&&e.person===p.id&&overlap(e.start,e.end,season.start,season.end))).sort((a,b)=>hash(m.attendance.seed+'vac'+a.id)-hash(m.attendance.seed+'vac'+b.id));
 if(previous&&!employees.length)throw Error('Urlaubsplanung für diese Saison bereits durchgeführt.');
 for(const p of employees){
  const first=[today,season.start,p.start||p.trainingStart].sort().at(-1),last=season.end;
  if(first>last)continue;
  if(entries(n,'leaves').some(e=>!e.cancelled&&e.person===p.id&&overlap(e.start,e.end,first,last)))continue;
  const days=[];
  for(let d=first;d<last;d=P().nextDay(d)){
   const end=P().nextDay(d);
   if(P().duty(n,p,d)==='duty'&&P().duty(n,p,end)==='duty'&&!holiday(s,d)&&!holiday(s,end))days.push(d);
  }
  days.sort((a,b)=>hash(m.attendance.seed+'vac'+p.id+a)-hash(m.attendance.seed+'vac'+p.id+b));
  let found=false;
  for(const d of days){try{n=addLeave(n,s,p.id,d,P().nextDay(d),{source:'auto',today});found=true;count++;break}catch(e){/* try a different date */}}
  if(!found)unplanned.push(p.id);
 }
 const existing=n.attendance.vacationRuns.find(r=>r.start===season.start);if(existing){existing.count+=count;existing.unplanned=unplanned;}else n.attendance.vacationRuns.push({start:season.start,end:season.end,count,unplanned});
 return n;
}
function pendingVacation(m,season){return !season?0:m.employees.filter(p=>!P().teamById(p.team)?.planned&&P().active(p,season.end)&&!entries(m,'leaves').some(e=>!e.cancelled&&e.person===p.id&&overlap(e.start,e.end,season.start,season.end))).length;}
function conflicts(m,s,today){try{return entries(m,'leaves').filter(e=>!e.cancelled&&m.employees.some(p=>p.id===e.person)&&e.end>=today&&ranges(s).some(r=>overlap(e.start,e.end,r.start,r.end)))}catch{return []}}
g.OperationsAttendance={upgrade,holidayState,illness,status,plan,addLeave,addSick,cancel,autoLeave,conflicts,leaveAccount,annualBudget,setAnnualBudget,slotsFor,area,pendingVacation,patrolMap,patrolDistance,patrolJobs,addPatrolJob,finishPatrolJob};
})(globalThis);
