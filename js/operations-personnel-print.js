(function(g){
'use strict';
const P=()=>g.OperationsPersonnel,A=()=>g.OperationsAttendance;
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function monthDays(month){
 if(!/^\d{4}-\d{2}$/.test(month)||!P().dayOK(month+'-01'))throw Error('Bitte einen gültigen Monat auswählen.');
 const days=[];for(let d=month+'-01';d.startsWith(month+'-');d=P().nextDay(d))days.push(d);return days;
}
const weekday=d=>new Date(d+'T12:00Z').getUTCDay();
const codes={duty:'D',free:'F',sick:'K',vacation:'U',inactive:'–'};
function groups(model,month,team='all'){
 const days=monthDays(month),people=model.employees.filter(e=>days.some(d=>P().active(e,d)));
 const output=[];
 for(const t of P().teams.filter(t=>team==='all'||team===t.id)){
   const regular=people.filter(p=>p.team===t.id);
   // All-staff export lists each person once; training rotations shown in a separate section.
   const trainees=team==='all'?[]:people.filter(p=>p.role==='apprentice'&&days.some(d=>P().active(p,d)&&P().assignedTeam(model,p,d)===t.id));
   if(regular.length||trainees.length)output.push({title:t.name,rows:[...regular,...trainees]});
 }
 if(team==='all'||team==='leader'){const rows=people.filter(p=>p.role==='leader');if(rows.length)output.push({title:'Betriebsleitung',rows});}
 if(team==='all'||team==='apprentice'){const rows=people.filter(p=>p.role==='apprentice');if(rows.length)output.push({title:'Lehrlinge',rows});}
 return {days,groups:output};
}
function html(model,month,team,now){
 const result=groups(model,month,team),heading=new Date(month+'-01T12:00Z').toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'});
 const labels={duty:'Dienst',free:'Frei',sick:'Krank',vacation:'Urlaub',inactive:'Kein Vertrag'};
 const head='<thead><tr><th class="name">Name / Qualifikation</th>'+result.days.map(d=>'<th class="'+([0,6].includes(weekday(d))?'weekend':'')+'">'+Number(d.slice(8))+'<br><small>'+['So','Mo','Di','Mi','Do','Fr','Sa'][weekday(d)]+'</small></th>').join('')+'</tr></thead>';
 const table=grp=>'<section><h2>'+escape(grp.title)+'</h2><table>'+head+'<tbody>'+grp.rows.map(e=>'<tr><th class="name">'+escape(e.name)+'<small>'+escape(P().roles[e.role])+(e.role==='leader'?' · '+escape((e.units||[]).map(n=>n==='Weltcup-Lift'?'Weltcup':n).join(' / ')):'')+'</small></th>'+result.days.map(d=>{
   const state=A().status(model,e,d,now);
   // On a single-team report, show an apprentice only on days assigned to that team.
   const assigned=e.role==='apprentice'&&P().teamById(team)&&P().assignedTeam(model,e,d)!==team?'inactive':state;
   return '<td class="'+assigned+'" title="'+labels[assigned]+'">'+codes[assigned]+'</td>';
 }).join('')+'</tr>').join('')+'</tbody></table></section>';
 return '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Kaiserstein – Dienstplan '+escape(heading)+'</title><style>@page{size:A4 landscape;margin:9mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:10px;color:#152733;margin:0}h1{font-size:23px;margin:0;color:#173b57}h2{font-size:12px;margin:10px 0 4px;color:#173b57}header{border-bottom:2px solid #173b57;padding-bottom:7px;margin-bottom:8px}p{margin:4px 0}.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:10px;margin:5px 0}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #b5c3cb;padding:2px 0;text-align:center;line-height:1.15;height:18px;font-size:9px}thead th{background:#e8eef2;font-size:9px}th small{font-size:7px;font-weight:normal}.name{width:47mm;text-align:left;padding:3px 4px;overflow-wrap:anywhere}.name small{display:block;color:#344a59;font-size:8px}.weekend{background:#dae5f0}.duty{background:#dceee0}.free{background:#e1e6eb}.vacation{background:#e5dcfa}.sick{background:#f9d6d6;font-weight:bold}.inactive{color:#999;background:#f5f5f5}section{break-inside:avoid;page-break-inside:avoid}tr{break-inside:avoid}thead{display:table-header-group}@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}.screen{display:none}}@media screen{body{padding:18px;max-width:1400px;margin:auto}.screen{float:right;padding:8px 12px}}</style></head><body><button class="screen" onclick="window.print()">Drucken / als PDF speichern</button><header><h1>Kaiserstein · Dienstplan</h1><p><strong>'+escape(heading)+'</strong> · '+escape(team==='all'?'Alle Mitarbeiter':P().teamById(team)?.name||({leader:'Betriebsleitung',apprentice:'Lehrlinge'})[team]||team)+' · interner Personalplan</p><p>Regulärer Grunddienst 07:00–17:00 · Stand '+escape(now.day)+'</p><div class="legend"><span> D Dienst</span><span> F Frei</span><span> U Urlaub</span><span> K Krank</span><span> – Kein Vertrag / nicht zugeordnet</span></div><p>Nur feststehender Grunddienst und bekannte Abwesenheiten. Keine Tagesumverteilungen, Mittagsablösen oder Abenddienste.</p></header>'+result.groups.map(table).join('')+(!result.groups.length?'<p>Keine aktiven Mitarbeiter in diesem Monat.</p>':'')+'</body></html>';
}
g.OperationsPersonnelPrint={monthDays,groups,html};
})(globalThis);
