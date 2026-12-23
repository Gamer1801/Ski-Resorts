(function(g){
'use strict';
// Fictional personnel for the simulation. No public operational status is modified.
const roles={machinist:'Maschinist/in',station:'Stationsdienst',leader:'Betriebsleiter/in',apprentice:'Lehrling'};
const employment={permanent:'Festangestellt',seasonal:'Saisonkraft',training:'Ausbildung'};
const M='machinist',S='station';
const trio=[M,M,S];
function pool(station,list,phases=[0,2,4,1]){return list.map((role,i)=>({role,home:station,phase:phases[i]}));}
function two(id,name,drive,extra=false,planned=false){
 return {id,name,planned,units:[name],minimum:2,drive,stations:[['Talstation',1],['Bergstation',1]],slots:pool('Wechselbesetzung',extra?[...trio,M]:trio)};
}
const teams=[
 {id:'kaiser',name:'Kaisersteinbahn I + II',units:['Kaisersteinbahn I','Kaisersteinbahn II'],minimum:6,drive:'Mittelstation (I) / Bergstation (II)',stations:[['Talstation',2],['Mittelstation',2],['Bergstation',2]],slots:[...pool('Talstation',[S,S,S]),...pool('Mittelstation',trio),...pool('Bergstation',trio)]},
 two('jaeger','Jägerwaldbahn','Bergstation',true),
 two('wetter','Wettersteinbahn','Talstation',true),
 two('kaiserboden','Kaiserbodenlift','Bergstation',true),
 two('mulde','Muldenlift','Talstation'),
 two('steinalm','Steinalmlift','Bergstation'),
 {id:'dorf',name:'Dorfalmbahn',units:['Dorfalmbahn'],minimum:4,drive:'Talstation',stations:[['Talstation',2],['Bergstation',2]],slots:[...pool('Talstation',trio),...pool('Bergstation',[M,S,S]),{role:M,home:'Wechselbesetzung',phase:1}]},
 two('spitz','Spitzalmbahn','Talstation',true),
 two('steinkopf','Steinkopfbahn','Bergstation',true),
 two('hochkopf','Hochkopflift','Talstation'),
 two('scharten','Schartenlift','Talstation'),
 {id:'uebung','name':'Übungshanglift / Förderband',units:['Übungshanglift'],minimum:3,drive:'Talstation',stations:[['Talstation / Förderband',2],['Bergstation',1]],slots:[...pool('Talstation',trio),...pool('Bergstation',[S,S],[0,3])]},
 two('weltcup','Weltcup','Bergstation'),
 two('kaiserfels','Kaiserfelsbahn','Bergstation'),
 {id:'zentrale',name:'Zentrale · Ablösereserve',units:[],minimum:0,drive:'Talzentrale',stations:[],slots:[],support:true,planned:false}
];
// Stagger the optional extra permanent machinists across the six-day cycle.
let reservePhase=0;
for(const t of teams){const extra=t.slots.find(a=>a.role===M&&a.phase===1);if(extra)extra.phase=reservePhase++%6;}
const departments=[
 {id:'seilbahnen',name:'Seilbahnen'}, {id:'verwaltung',name:'Verwaltung / Zentrale'},
 {id:'pistendienst',name:'Pistendienst'},{id:'beschneiung',name:'Beschneiung'},
 {id:'praeparierung',name:'Pistenpräparierung'},{id:'rettung',name:'Rettung'},
 {id:'werkstatt',name:'Werkstatt'},{id:'marketing',name:'Marketing'},{id:'kassa',name:'Kassa'}
];
const CENTRAL_TARGET=30;
function departmentOf(p){return p.department||(p.team==='zentrale'?'verwaltung':'seilbahnen');}
function departmentName(id){return departments.find(d=>d.id===id)?.name||id||'Nicht zugeordnet';}
function canLiftWork(p){return ['machinist','station'].includes(p.role)&&(departmentOf(p)==='seilbahnen'||p.team==='zentrale'&&p.role==='machinist'||p.liftReliefQualified===true&&p.liftReliefAvailable===true);}
function roleLabel(p){return roles[p.role]||p.qualification||p.role||'–';}
const leadership=[
 ['Kaisersteinbahn I','Kaisersteinbahn II'],
 ['Jägerwaldbahn','Kaiserfelsbahn'],
 ['Wettersteinbahn','Muldenlift'],
 ['Kaiserbodenlift','Weltcup'],
 ['Steinalmlift','Dorfalmbahn','Übungshanglift'],
 ['Spitzalmbahn','Steinkopfbahn'],
 ['Hochkopflift','Schartenlift']
];
const apprenticeTeams=['kaiser','jaeger','wetter','dorf','spitz','steinkopf','weltcup','kaiserfels'];
const female=['Anna','Katharina','Elisabeth','Lena','Julia','Hannah','Sophie','Marlene','Theresa','Nina','Clara','Verena','Eva','Lisa','Sabine','Marie','Johanna','Lea','Franziska','Miriam','Laura','Sandra','Isabel','Barbara','Amelie','Sarah','Magdalena','Simone','Selina','Daniela','Christina','Anja','Helene','Antonia','Nora','Paula'];
const male=['Matthias','Lukas','Thomas','Jakob','Andreas','Florian','Michael','Sebastian','Simon','Stefan','Martin','Alexander','David','Christoph','Tobias','Felix','Johannes','Markus','Philipp','Dominik','Daniel','Oliver','Fabian','Patrick','Georg','Benjamin','Paul','Maximilian','Christian','Raphael','Moritz','Josef','Anton','Bernhard','Vincent','Julian'];
const surnames=['Gruber','Moser','Bauer','Mayr','Huber','Steiner','Winkler','Fuchs','Berger','Aigner','Hofer','Pichler','Leitner','Brunner','Eder','Schmid','Koller','Rainer','Schuster','Baumann','Stocker','Reiter','Winter','Fischer','Weber','Lang','Egger','Kraus','Schwarz','Haas','Wallner','Kogler','Seidl','Kaiser','Weiss','Koch','Wolf','Eberl','Ortner','Binder','Wagner','Schneider','Neumann','Graf','Sonnleitner','Brenner','Bergmann','Lindner','Reichl','Kern','Wieser','Albrecht','Pfeiffer','Baier','Schaller','Zeller','Lorenz','Lenz','Freund','Kaufmann','Sailer'];
const dayOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function nextDay(d,n=1){if(!dayOK(d))throw Error('Ungültiges Datum');return new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);}
const mod=(n,m)=>((n%m)+m)%m;
const teamById=id=>teams.find(t=>t.id===id);
const seasonOK=s=>s?.type==='winter'&&dayOK(s.start)&&dayOK(s.end)&&s.start<=s.end;
function addPerson(model,props){
 let seq=model.nextId;
 const used=new Set(model.employees.map(p=>p.name));
 let name;
 // Fictional names: roughly one third women; roles and phases are independent.
 do{
  const a=seq%3===1?female:male,i=seq%3===1?Math.floor((seq-1)/3):Math.floor((seq-1)*2/3);
  name=a[mod(i*13,a.length)]+' '+surnames[mod(i*17+Math.floor(i/a.length)+Number(seq%3===1),surnames.length)];
  if(used.has(name)&&seq>female.length*surnames.length*2)name+=' '+seq;
  seq++;
 }while(used.has(name));
 const p={id:'MA-'+String(seq-1).padStart(3,'0'),name,gender:female.includes(name.split(' ')[0])?'female':'male',department:props.team==='zentrale'?'verwaltung':'seilbahnen',...props};
 model.nextId=seq;model.employees.push(p);return p;
}
function ensureCentral(model,day,target=CENTRAL_TARGET){
 if(!model||!dayOK(day)||!Number.isInteger(target)||target<0||target>240)throw Error('Ungültiger Personalstamm oder Reservebedarf.');
 const next=JSON.parse(JSON.stringify(model));
 for(const p of next.employees)p.department??=departmentOf(p);
 const central=next.employees.filter(e=>e.team==='zentrale'&&e.role===M&&e.employment==='permanent');
 const phaseCounts=Array(6).fill(0);
 for(const p of central)phaseCounts[mod(p.phase,6)]++;
 for(let i=central.length;i<target;i++){
  const phase=phaseCounts.indexOf(Math.min(...phaseCounts));phaseCounts[phase]++;
  addPerson(next,{role:M,home:'Talzentrale / Verwaltung',team:'zentrale',department:'verwaltung',employment:'permanent',phase,start:day});
 }
 return next;
}
function contractProps(s){return {season:s.name||'Winter '+s.start.slice(0,4),start:s.start,end:s.end};}
function seasonal(model,s){
 if(!seasonOK(s))throw Error('Bitte eine gültige Wintersaison aus der Saisonverwaltung wählen.');
 if(model.hirings.some(h=>s.start<=h.end&&s.end>=h.start))throw Error('Für diesen Zeitraum sind bereits Saisonkräfte eingestellt. Bestehende Verträge bleiben unverändert.');
 for(const t of teams)for(const slot of t.slots.filter(a=>a.role===S))addPerson(model,{...slot,team:t.id,employment:'seasonal',...contractProps(s)});
 model.hirings.push({...contractProps(s),count:teams.reduce((n,t)=>n+t.slots.filter(a=>a.role===S).length,0)});
 return model;
}
function initialize(s,day){
 if(!seasonOK(s)||!dayOK(day))throw Error('Wintersaison oder Datum ungültig.');
 const model={version:1,nextId:1,anchor:s.start,trainingRotationMonths:2,employees:[],hirings:[],rules:{shiftStart:'07:00',regularEnd:'17:00',lunchStart:'11:30',lunchEnd:'14:00',lunchMinutes:60,weatherStandbyUntil:'14:00',eveningOvertime:true}};
 for(const t of teams)for(const slot of t.slots.filter(a=>a.role===M))addPerson(model,{...slot,team:t.id,employment:'permanent',start:s.start});
 for(const [i,units] of leadership.entries())addPerson(model,{role:'leader',employment:'permanent',phase:mod(i*2,6),home:'Betriebsleitung',start:s.start,units:[...units]});
 for(let i=0;i<8;i++)addPerson(model,{role:'apprentice',employment:'training',phase:mod(i*2,6),trainingIndex:i,trainingStart:s.start,home:'Ausbildung'});
 return ensureCentral(seasonal(model,s),day<s.start?s.start:day);
}
function hireSeason(model,s){
 if(!model||model.version!==1)throw Error('Personalstamm zuerst anlegen.');
 return seasonal(JSON.parse(JSON.stringify(model)),s);
}
function active(p,day){return p.employment==='seasonal'?p.start<=day&&day<=p.end:p.employment==='training'?day>=p.trainingStart:!p.start||day>=p.start;}
function duty(model,p,day){if(!dayOK(day)||!dayOK(model.anchor))throw Error('Ungültiges Dienstplandatum');if(!active(p,day))return 'inactive';const offset=(Date.parse(day)-Date.parse(model.anchor))/86400000;return mod(offset+p.phase,6)<4?'duty':'free';}
function firstFree(model,p,day){return duty(model,p,day)==='free'&&duty(model,p,nextDay(day,-1))==='duty';}
function assignedTeam(model,p,day){
 if(p.role==='apprentice'){
  const months=(Number(day.slice(0,4))-Number(p.trainingStart.slice(0,4)))*12+Number(day.slice(5,7))-Number(p.trainingStart.slice(5,7));
  const rotation=Math.max(1,Math.min(12,Number(model.trainingRotationMonths)||2));
  return apprenticeTeams[mod(p.trainingIndex+Math.floor(Math.max(0,months)/rotation),apprenticeTeams.length)];
 }
 return p.team||null;
}
function rows(model,day,{historical=false,getStatus=duty}={}){
 return model.employees.filter(p=>historical||active(p,day)).map(p=>({...p,department:departmentOf(p),...(p.units?{units:p.units.map(n=>n==='Weltcup-Lift'?'Weltcup':n)}:{}),assignedTeam:assignedTeam(model,p,day),status:getStatus(model,p,day),planned:!!teamById(p.team)?.planned}));
}
function summarize(model,day,getStatus=duty){
 const people=rows(model,day,{getStatus}),regular=people.filter(p=>canLiftWork(p)&&!p.planned),planned=people.filter(p=>p.planned);
 const byTeam=teams.map(t=>{
  const roster=people.filter(p=>p.assignedTeam===t.id),staff=roster.filter(p=>p.role!== 'apprentice'),working=staff.filter(p=>p.status==='duty');
  return {team:t,staff:staff.length,duty:working.length,machinists:working.filter(p=>p.role===M).length,free:staff.filter(p=>p.status==='free').length,absent:staff.filter(p=>['vacation','sick'].includes(p.status)).length,apprentices:roster.filter(p=>p.role==='apprentice'&&p.status==='duty').length};
 });
 return {regular:regular.length,stationRegular:regular.filter(p=>p.team!=='zentrale').length,central:regular.filter(p=>p.team==='zentrale').length,centralDuty:regular.filter(p=>p.team==='zentrale'&&p.status==='duty').length,duty:regular.filter(p=>p.status==='duty').length,free:regular.filter(p=>p.status==='free').length,vacation:regular.filter(p=>p.status==='vacation').length,sick:regular.filter(p=>p.status==='sick').length,permanent:regular.filter(p=>p.employment==='permanent').length,seasonal:regular.filter(p=>p.employment==='seasonal').length,leaders:people.filter(p=>p.role==='leader').length,leadersDuty:people.filter(p=>p.role==='leader'&&p.status==='duty').length,apprentices:people.filter(p=>p.role==='apprentice').length,apprenticesDuty:people.filter(p=>p.role==='apprentice'&&p.status==='duty').length,planned:planned.length,minimum:teams.filter(t=>!t.planned).reduce((n,t)=>n+t.minimum,0),byTeam};
}
g.OperationsPersonnel={roles,employment,teams,leadership,dayOK,nextDay,seasonOK,teamById,initialize,hireSeason,active,duty,firstFree,assignedTeam,rows,summarize,female,male,departments,departmentOf,departmentName,canLiftWork,roleLabel,ensureCentral,CENTRAL_TARGET};
})(typeof window==='undefined'?globalThis:window);
