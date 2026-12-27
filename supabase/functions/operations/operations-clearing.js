(function(g){
'use strict';
// Planning estimate of new snow since the last scheduled clearance, not a sensor value.
const W=()=>g.OperationsWeather,A=()=>g.OperationsAttendance,P=()=>g.OperationsPersonnel;
const finite=Number.isFinite,round=n=>Math.round(n*1000000)/1000000;
function snow(w,s,day,e,from,to){
 let depth=0,known=true;
 for(let a=from;a<to;){const b=Math.min(to,(Math.floor(a/60)+1)*60),d=new Date(day+'T12:00Z');d.setUTCDate(d.getUTCDate()+Math.floor(a/1440));const m=((a%1440)+1440)%1440;
  const rate=finite(s.override?.snowfall)&&s.override.snowfall>=0?s.override.snowfall:W().point(w,e,d.toISOString().slice(0,10),m)?.snowfall;
  if(finite(rate))depth+=Math.max(0,rate)*(b-a)/60;else known=false;a=b;}
 return {depth,known};
}
function build(now,lifts,rows,prior,report,settings={},patrol,manualEnd){
 const {day,minute}=now,w=report?.weather||{},old=prior?.snowClearing,previous=old?.day===day?old:null,from=previous?Math.min(minute,previous.minute): -420;
 const out={day,minute,stations:[],tasks:[]},sites=new Map(),claimed=new Set();
 const ready=r=>r&&!manualEnd&&['station','preparation','weather','relief'].includes(r.kind)&&r.station&&!r.mealWaiting;
 for(const l of lifts){
  if(!W().profile(l.name,settings))continue;
  const stations=W().stationWeather(l.name,w,settings,day,minute).filter(x=>x.station!=='Streckenabschnitt');
  for(const x of stations){const station=x.station.includes('Mittelstation')?'Mittelstation':x.station,id=l.team+'|'+station;
   const candidate={id,team:l.team,station,area:l.area,lift:station==='Mittelstation'?'Kaisersteinbahn':l.name,elevation:x.elevation,rate:x.value,severity:x.severity,enabled:!['off','weatherHome','fault','night','garaged','finished'].includes(l.phase)&&minute>=420&&!manualEnd};
   const prev=sites.get(id);if(!prev)sites.set(id,candidate);else {prev.enabled||=candidate.enabled;if((candidate.rate??-1)>(prev.rate??-1)){prev.rate=candidate.rate;prev.severity=candidate.severity;prev.elevation=candidate.elevation;}}}
 }
 const activePatrol=new Map((patrol?.active||[]).filter(j=>j.person).map(j=>[j.person,j]));
 const freeFor=(r,start,end)=>!(r.events||[]).some(e=>['pause','relief','travel'].includes(e.kind)&&e.start<end&&start<e.end);
 const hasSpare=r=>rows.some(q=>q.person.id!==r.person.id&&q.kind==='patrol'&&!q.patrolTask&&!claimed.has(q.person.id)&&A().area(q.person.team)===A().area(r.person.team)&&(!activePatrol.has(q.person.id)||activePatrol.get(q.person.id).priority===4));
 const available=(r,site,scope,duration)=>{if(!r||claimed.has(r.person.id)||!freeFor(r,minute,minute+duration+15))return false;
  if(scope==='station')return ready(r)&&r.team===site.team&&r.station===site.station;
  if(site.severity==='extreme'||settings.extreme||w.gust>=120||w.code>=95)return false;
  if(r.kind==='reserve')return !r.station||r.station==='Reserve';
  return r.kind==='patrol'&&!r.patrolTask&&(!activePatrol.has(r.person.id)||activePatrol.get(r.person.id).priority===4)&&hasSpare(r);
 };
 const assign=(r,site,task)=>{claimed.add(r.person.id);if(task.scope==='station'){r.snowTask=task;r.detail=(r.detail?r.detail+' · ':'')+'Schnee räumen am Stationsplatz; Stationsdienst bleibt besetzt.';return;}
  const j=activePatrol.get(r.person.id);if(j&&j.priority===4){j.done=true;j.cancelled=true;}
  r.kind='snowWork';r.label='Schneeräumung';r.detail=(minute<task.arrival?'Unterwegs zur ':'Schneeräumung an der ')+site.station+' · '+site.lift;r.assignmentLabel=site.lift+' · '+site.station;r.until=task.end;r.snowTask=task;
 };
 // Existing support jobs take precedence over new jobs. Extreme accumulation first.
 const sorted=[...sites.values()].sort((a,b)=>(b.rate??0)-(a.rate??0)||a.id.localeCompare(b.id));
 for(const site of sorted){
  const before=previous?.stations.find(v=>v.id===site.id),inc=snow(w,settings,day,site.elevation,from,minute);
  const state={...site,stationDepth:round((before?.stationDepth||0)+inc.depth),outdoorDepth:round((before?.outdoorDepth||0)+inc.depth),known:(before?.known??true)&&inc.known,lastStation:before?.lastStation??null,lastOutdoor:before?.lastOutdoor??null};
  for(const scope of ['station','outdoor']){
   const field=scope==='station'?'stationDepth':'outdoorDepth',last=scope==='station'?'lastStation':'lastOutdoor';
   let task=previous?.tasks.find(t=>t.site===site.id&&t.scope===scope&&t.state==='active');
   if(task){const r=rows.find(r=>r.person.id===task.person);
    if(site.enabled&&available(r,site,scope,Math.max(1,task.end-minute))){
     if(minute>=task.end){if(scope==='outdoor'&&patrol)patrol.locations[task.person]={area:site.area,location:site.lift,at:task.end};const remainder=snow(w,settings,day,site.elevation,task.end,minute);state[field]=round(remainder.depth);state[last]=task.end;state.known=remainder.known&&inc.known;task=null;}
     else {task={...task};assign(r,site,task);out.tasks.push(task);continue;}
    }else task=null;
   }
   if(!site.enabled||state[field]<1.5)continue;
   const duration=Math.min(25,Math.max(5,Math.ceil(state[field]*2/5)*5)),need=scope==='station'||state[field]>=3||(site.rate??0)>=3;
   if(!need)continue;
   const candidates=rows.filter(r=>available(r,site,scope,duration)).map(r=>({r,travel:scope==='station'?0:A().patrolDistance(patrol?.locations?.[r.person.id]||{area:A().area(r.person.team),location:r.assignmentLabel||r.team},{area:site.area,location:site.lift}),local:A().area(r.person.team)===site.area}));
   candidates.sort((a,b)=>Number(b.local)-Number(a.local)||a.travel-b.travel||a.r.person.id.localeCompare(b.r.person.id));
   const c=candidates.find(c=>freeFor(c.r,minute,minute+duration+2*c.travel));task={id:site.id+'|'+scope,site:site.id,scope,area:site.area,lift:site.lift,station:site.station,depth:state[field],state:c?'active':'waiting',person:c?.r.person.id||null,name:c?.r.person.name||null,start:minute,arrival:c?minute+c.travel:null,end:c?minute+c.travel+duration:null};
   if(c)assign(c.r,site,task);out.tasks.push(task);
  }
  out.stations.push(state);
 }
 if(patrol)patrol.active=patrol.active.filter(j=>!j.done);
 return out;
}
g.OperationsClearing={build,snow};
})(globalThis);
