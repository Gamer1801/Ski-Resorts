(function(g){
'use strict';
const P=()=>g.OperationsPersonnel,A=()=>g.OperationsAttendance;
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
// Free days use the team colour; absence colours are consistent throughout all departments.
const colors={duty:'#ffffff',free:'#00a6e8',vacation:'#b75af5',sick:'#ff4052',inactive:'#d8dde3'};
const eveningColor='#5639bb';
const teamColors={'patrol-kaiser':'#ffd000','patrol-jakob':'#e69b00',kaiser:'#00b5f0',jaeger:'#ffbd00',wetter:'#00cfa3',kaiserboden:'#3979ee',mulde:'#ff8a24',steinalm:'#16b94c',dorfbahn:'#129a84',dorf:'#00c7db',spitz:'#e6d600',steinkopf:'#a6e52b',hochkopf:'#00a8a0',scharten:'#ffab61',uebung:'#508bff',weltcup:'#ef6cce',kaiserfels:'#a9a9a9',zentrale:'#1ba7b0',leader:'#f8d52c',apprentice:'#43c5e8',pistendienst:'#e9be22',beschneiung:'#159af1',praeparierung:'#a4dc3e',rettung:'#f28c20',werkstatt:'#2dc56d',marketing:'#f26fc1',kassa:'#42c2b9',verwaltung:'#1ba7b0'};
const labels={duty:'Dienst',free:'Frei (Anlagenfarbe)',vacation:'Urlaub',sick:'Krank',inactive:'Kein Vertrag / nicht zugeordnet'};
const teamColor=id=>teamColors[id]||colors.free;
const cellColor=(state,group)=>state==='free'?group.color:colors[state]||colors.inactive;
function monthDays(month){
 if(!/^\d{4}-\d{2}$/.test(month)||!P().dayOK(month+'-01'))throw Error('Bitte einen gültigen Monat auswählen.');
 const days=[];for(let d=month+'-01';d.startsWith(month+'-');d=P().nextDay(d))days.push(d);return days;
}
const weekday=d=>new Date(d+'T12:00Z').getUTCDay();
function groupLabel(team){
 if(team==='all')return 'Alle Mitarbeiter';
 if(team.startsWith('dept:'))return P().departmentName(team.slice(5));
 return P().teamById(team)?.name||({leader:'Betriebsleitung',apprentice:'Lehrlinge'})[team]||team;
}
function groups(model,month,team='all'){
 const days=monthDays(month),dept=team.startsWith('dept:')?team.slice(5):null,all=team==='all'||!!dept;
 const people=model.employees.filter(e=>days.some(d=>P().active(e,d))&&(!dept||P().departmentOf(e)===dept));
 const output=[],listed=new Set();
 const add=(id,title,department,sections)=>{
  const visible=sections.filter(s=>s.rows.length),rows=visible.flatMap(s=>s.rows);if(!rows.length)return;
  output.push({id,title,department,color:teamColor(id),sections:visible,rows});for(const p of rows)listed.add(p.id);
 };
 // Fixed work assignments remain unchanged. Flexible teams are not given fictitious home stations.
 for(const t of P().teams.filter(t=>all||team===t.id).sort((a,b)=>Number(!!a.support)-Number(!!b.support))){
   const regular=people.filter(p=>p.team===t.id&&p.role!=='apprentice'&&p.role!=='leader');
   const trainees=people.filter(p=>p.role==='apprentice'&&days.some(d=>P().active(p,d)&&P().assignedTeam(model,p,d)===t.id));
   const sectionNames=[...new Set([...t.stations.map(s=>s[0]),...regular.map(p=>p.home||'Wechselbesetzung')])];
   const sections=sectionNames.map(title=>({title,rows:regular.filter(p=>(p.home||'Wechselbesetzung')===title)}));
   if(trainees.length)sections.push({title:'Ausbildung',rows:trainees});
   add(t.id,t.name,P().departmentName(t.department||'seilbahnen'),sections);
 }
 if(all||team==='leader')add('leader','Betriebsleitung',P().departmentName('seilbahnen'),[{title:'',rows:people.filter(p=>p.role==='leader')}]);
 if(team==='apprentice')add('apprentice','Lehrlinge',P().departmentName('seilbahnen'),[{title:'',rows:people.filter(p=>p.role==='apprentice')}]);
 if(all){
  const other=new Map();for(const p of people.filter(p=>!listed.has(p.id))){const id=P().departmentOf(p);if(!other.has(id))other.set(id,[]);other.get(id).push(p);}
  for(const [id,rows] of other)add(id,P().departmentName(id),P().departmentName(id),[{title:'',rows}]);
 }
 // Department order, retaining the configured lift order within each department.
 output.sort((a,b)=>P().departments.findIndex(d=>d.name===a.department)-P().departments.findIndex(d=>d.name===b.department));
 return {days,groups:output};
}
function dayState(model,e,d,now,group){
 if(e.role==='apprentice'&&P().teamById(group.id)&&P().assignedTeam(model,e,d)!==group.id)return 'inactive';
 return A().status(model,e,d,now);
}
function eveningRoster(model,month,now,settings={},items=[],report=null){
 const L=g.OperationsLifecycle;if(!L?.plannedEvening||!g.OperationsEvening?.calendar)return {events:[],byPersonDay:new Map(),available:false};
 const events=monthDays(month).flatMap(day=>L.plannedEvening(model,day,now,items,report,settings));
 const byPersonDay=new Map();for(const e of events)for(const c of e.crew)if(c.id)byPersonDay.set(c.id+'|'+e.day,{...c,event:e});
 return {events,byPersonDay,available:true};
}
const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const eveningTitle=c=>c?'Abenddienst · Nachtski · '+c.lift+' · '+c.station+' · '+time(c.event.from)+'–'+time(c.until)+' Uhr':'';
function relevantEvenings(roster,result,team){
 const ids=new Set(result.groups.flatMap(g=>g.rows.map(p=>p.id)));
 return roster.events.filter(e=>team==='all'||team==='dept:seilbahnen'||e.crew.some(c=>ids.has(c.id))||e.crew.some(c=>c.team===team));
}
const legend=()=>'<div class="legend">'+Object.entries(labels).map(([key,label])=>'<span><i class="swatch" style="background:'+colors[key]+'"></i>'+escape(label)+'</span>').join('')+'<span><i class="swatch" style="background:linear-gradient(to bottom,#ffffff 45%,#5639bb 45%)"></i>Abenddienst (Nachtski)</span><span><i class="swatch" style="background:#ffdf71"></i>Wochenende</span><span><i class="swatch" style="background:#ff9e47"></i>Ferien / Feiertage</span></div>';
function dateClass(day,settings){const h=A().holidayState(settings,day);return h.configured&&h.blocked&&!h.error?'holiday':[0,6].includes(weekday(day))?'weekend':'';}
function html(model,month,team,now,settings={},items=[],report=null){
 const result=groups(model,month,team),heading=new Date(month+'-01T12:00Z').toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}),full=team==='all'||team.startsWith('dept:'),cols=result.days.length+1,evenings=eveningRoster(model,month,now,settings,items,report);
 const head='<thead><tr><th class="name">Mitarbeiter / Qualifikation</th>'+result.days.map(d=>'<th class="'+dateClass(d,settings)+'">'+Number(d.slice(8))+'<br><small>'+['So','Mo','Di','Mi','Do','Fr','Sa'][weekday(d)]+'</small></th>').join('')+'</tr></thead>';
 let prevDept='';
 const content=result.groups.map(grp=>{
  const dep=grp.department!==prevDept?'<tr class="department"><th colspan="'+cols+'">'+escape(grp.department)+'</th></tr>':'';prevDept=grp.department;
  return '<tbody>'+dep+'<tr class="team"><th colspan="'+cols+'"><i class="swatch" style="background:'+grp.color+'"></i>'+escape(grp.title)+' <small>('+grp.rows.length+')</small></th></tr>'+grp.sections.map(s=>(s.title?'<tr class="station"><th colspan="'+cols+'">'+escape(s.title)+'</th></tr>':'')+s.rows.map(e=>'<tr><th class="name">'+escape(e.name)+'<small>'+escape(P().roleLabel(e))+(e.role==='leader'?' · '+escape((e.units||[]).map(n=>n==='Weltcup-Lift'?'Weltcup':n).join(' / ')):'')+'</small></th>'+result.days.map(d=>{
   const state=dayState(model,e,d,now,grp),evening=state==='duty'?evenings.byPersonDay.get(e.id+'|'+d):null,label=labels[state]+(evening?' · '+eveningTitle(evening):'');
   // Coloured SVG foreground ensures colour-only cells also print without background graphics.
   return '<td class="status-cell '+state+'" title="'+escape(label)+'" aria-label="'+escape(label)+'"><svg class="status-color" viewBox="0 0 100 100" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="100" height="100" fill="'+cellColor(state,grp)+'"/>'+(evening?'<rect x="0" y="45" width="100" height="55" fill="'+eveningColor+'"/>':'')+'</svg></td>';
  }).join('')+'</tr>').join('')).join('')+'</tbody>';
 }).join('');
 const eventList=relevantEvenings(evenings,result,team),details=eventList.length?'<section class="evening-details"><h2>Geplante Abenddienste · Nachtski</h2><p>Vorbehaltlich Wetter, Betriebslage und Krankmeldungen. Frühere Tage sind rechnerische Planung, kein Arbeitszeitnachweis.</p><table><thead><tr><th>Datum / Anlage</th><th>Betrieb / Dienst bis</th><th>Geplante Besetzung</th></tr></thead><tbody>'+eventList.map(e=>'<tr><th>'+escape(e.day.split('-').reverse().join('.')+' · '+e.lift)+'</th><td>'+time(e.start)+'–'+time(e.end)+' / '+time(e.finish)+'</td><td>'+e.crew.map(c=>escape(c.station+': '+c.name+(c.drive?' (Antrieb)':''))).join('<br>')+'</td></tr>').join('')+'</tbody></table></section>':'';
 return '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Kaiserstein – Dienstplan '+escape(heading)+'</title><style>@page{size:'+(full?'A3 portrait':'A4 landscape')+';margin:9mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:10px;color:#152733;margin:0}h1{font-size:23px;margin:0;color:#173b57}header{border-bottom:2px solid #173b57;padding-bottom:7px;margin-bottom:8px}p{margin:4px 0}.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:9px;margin:6px 0;justify-content:flex-start}.legend span{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}.swatch{display:inline-block;width:11px;height:11px;border:1px solid #536474;vertical-align:middle;margin-right:5px}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #aebac4;padding:2px 0;text-align:center;line-height:1.15;height:18px;font-size:9px}thead th{background:#e8eef2;font-size:9px}th small{font-size:7px;font-weight:normal}.name{width:48mm;text-align:left;padding:3px 4px;overflow-wrap:anywhere}.name small{display:block;color:#344a59;font-size:8px}.weekend{background:#ffdf71}.holiday{background:#ff9e47}.department th{background:#173b57;color:#fff;text-align:left;padding:5px;font-size:11px}.team th{background:#e8eef2;text-align:left;padding:4px;font-size:10px}.station th{background:#f4f6f7;text-align:left;padding:2px 6px;font-weight:normal}.department,.team,.station{break-after:avoid;page-break-after:avoid}.status-cell{padding:0;position:relative;overflow:hidden}.status-color{display:block;width:100%;height:100%;min-height:17px}tr{break-inside:avoid}thead{display:table-header-group}.evening-details{break-before:page}.evening-details td,.evening-details th{text-align:left;padding:6px;vertical-align:top}.evening-details th:nth-child(3){width:50%}@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}.screen{display:none}}@media screen{body{padding:18px;max-width:1400px;margin:auto}table{min-width:1000px}.screen{float:right;padding:8px 12px}}</style></head><body><button class="screen" onclick="window.print()">Drucken / als PDF speichern</button><header><h1>Kaiserstein · Dienstplan</h1><p><strong>'+escape(heading)+'</strong> · '+escape(groupLabel(team))+' · interner Personalplan</p><p>Regulärer Grunddienst 07:00–17:00 · Stand '+escape(now.day)+'</p><p>Fester Dienstplan und bekannte Abwesenheiten. Geplante Abenddienste farblich markiert. Keine Untertagsablösen. Abendplan ist keine Bestätigung tatsächlich geleisteter Stunden.</p>'+legend()+'</header>'+(result.groups.length?'<table>'+head+content+'</table>':'<p>Keine aktiven Mitarbeiter in diesem Monat.</p>')+details+'</body></html>';
}
g.OperationsPersonnelPrint={monthDays,groups,html,colors,labels,groupLabel,teamColor,cellColor,dayState,dateClass,eveningColor,eveningRoster,eveningTitle,relevantEvenings};
})(globalThis);
