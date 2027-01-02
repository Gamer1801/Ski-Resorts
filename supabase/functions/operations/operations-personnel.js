(function(g){
'use strict';
// Fictional personnel for the simulation. No public operational status is modified.
const roles={machinist:'Maschinist/in',station:'Stationsdienst',leader:'Betriebsleiter/in',apprentice:'Lehrling'};
const employment={permanent:'Festangestellt',seasonal:'Saisonkraft',training:'Ausbildung'};
const M='machinist',S='station';
const dragTeams=new Set(['kaiserboden','mulde','steinalm','hochkopf','scharten','uebung']);
const fixedTeams=new Set(['weltcup','kaiserfels']);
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
 {id:'dorfbahn',name:'Dorfbahn St. Jakob',units:['Dorfbahn St. Jakob'],minimum:4,drive:'Bergstation',stations:[['Talstation',2],['Bergstation',2]],slots:[...pool('Talstation',[M,M,M]),...pool('Bergstation',[M,M,M])]},
 two('spitz','Spitzalmbahn','Talstation',true),
 two('steinkopf','Steinkopfbahn','Bergstation',true),
 two('hochkopf','Hochkopflift','Talstation'),
 two('scharten','Schartenlift','Talstation'),
 {id:'uebung','name':'Übungshanglift / Förderband',units:['Übungshanglift'],minimum:3,drive:'Talstation',stations:[['Talstation / Förderband',2],['Bergstation',1]],slots:[...pool('Talstation',trio),...pool('Bergstation',[S,S],[0,3])]},
 two('weltcup','Weltcup','Bergstation'),
 two('kaiserfels','Kaiserfelsbahn','Bergstation'),
 {id:'patrol-kaiser',name:'Pisten- und Rettungsdienst Kaiserstein',units:[],minimum:0,drive:'',stations:[],slots:[],support:true,department:'pistendienst'},
 {id:'patrol-jakob',name:'Pisten- und Rettungsdienst St. Jakob',units:[],minimum:0,drive:'',stations:[],slots:[],support:true,department:'pistendienst'}
];
// 65 lift positions; only one permanent, instructed attendant per drag lift.
for(const t of teams.filter(t=>dragTeams.has(t.id))){
 t.slots=t.slots.map((x,i)=>({...x,role:S,permanent:i===0,qualification:'station',responsible:i===0}));
}
for(const t of teams.filter(t=>!t.support&&!dragTeams.has(t.id))){
 const qualified=t.slots.filter(x=>x.role===M);
 qualified.forEach((s,i)=>{s.qualification=fixedTeams.has(t.id)?'fixed':'coupled';});
 if(t.id==='kaiser'){
  for(const [station,lift] of [['Mittelstation','Kaisersteinbahn I'],['Bergstation','Kaisersteinbahn II']]){
   const head=qualified.find(s=>s.home===station);head.qualification='technician';head.leadLift=lift;
  }
 }else{
  const head=qualified.find(s=>s.home===t.drive)||qualified[0];head.leadLift=t.units[0];
  if(['dorf','dorfbahn','spitz','jaeger'].includes(t.id))head.qualification='technician';
 }
}
for(const [id,count,permanent] of [['patrol-kaiser',15,8],['patrol-jakob',9,4]]){
 const t=teams.find(t=>t.id===id);
 t.slots=Array.from({length:count},(_,i)=>({role:i<permanent?M:S,qualification:i<permanent?(i<permanent*0.75?'coupled':'fixed'):'station',home:'Pisten- und Rettungsdienst',phase:[0,1,2,3,4,5,0,2,4,0,1,2,3,4,5][i],firstAid:true}));
}
// Stagger the optional extra permanent machinists across the six-day cycle.
let reservePhase=0;
for(const t of teams.filter(t=>!t.support)){const extra=t.slots.find(a=>a.role===M&&a.phase===1);if(extra)extra.phase=reservePhase++%6;}
const departments=[
 {id:'seilbahnen',name:'Seilbahnen'}, {id:'verwaltung',name:'Verwaltung / Zentrale'},
 {id:'pistendienst',name:'Pisten- und Rettungsdienst'},{id:'beschneiung',name:'Beschneiung'},
 {id:'praeparierung',name:'Pistenpräparierung'},{id:'rettung',name:'Rettung'},
 {id:'werkstatt',name:'Werkstatt'},{id:'marketing',name:'Marketing'},{id:'kassa',name:'Kassa'}
];
const STRUCTURE_VERSION=4;
function departmentOf(p){return p.department||(p.team?.startsWith('patrol-')?'pistendienst':p.team==='zentrale'?'verwaltung':'seilbahnen');}
function departmentName(id){return departments.find(d=>d.id===id)?.name||id||'Nicht zugeordnet';}
const isPatrol=p=>p?.team?.startsWith('patrol-')===true;
function age(p,day){if(!dayOK(p?.birthDate)||!dayOK(day))return null;let n=Number(day.slice(0,4))-Number(p.birthDate.slice(0,4));if(day.slice(5)<p.birthDate.slice(5))n--;return n;}
function qualification(p){return p?.qualification||(p?.role==='machinist'?'coupled':p?.role==='leader'?'technician':'station');}
function canLiftWork(p,day){if(!p)return false;if(p.role==='apprentice')return age(p,day)>=18&&p.stationTrained===true;return ['machinist','station','leader'].includes(p.role)&&p.team!=='zentrale'&&(departmentOf(p)==='seilbahnen'||isPatrol(p)||p.role==='leader');}
function canDrive(p,team,day){if(!canLiftWork(p,day)||dragTeams.has(team))return false;const q=qualification(p);return q==='technician'||q==='coupled'||q==='fixed'&&fixedTeams.has(team);}
function eligible(p,slot,day){return canLiftWork(p,day)&&(!slot.drive||canDrive(p,slot.team,day));}
function roleLabel(p){
 if(p.role==='leader')return 'Betriebsleitung · Seilbahntechniker/in';
 if(p.role==='apprentice')return 'Lehrling'+(p.birthDate?' · geb. '+p.birthDate.split('-').reverse().join('.'):'');
 const q=qualification(p),label=q==='technician'?'Seilbahntechniker/in':q==='coupled'?'Maschinist/in · kuppelbar + fix':q==='fixed'?'Maschinist/in · fixgeklemmt':isPatrol(p)?'Pisten- und Rettungsdienst':'Stationsdienst';
 return (p.leadLift?'Hauptmaschinist/in · ':p.responsible?'Schleppliftverantwortung · ':'')+label;
}
const leadership=[
 ['Kaisersteinbahn I','Kaisersteinbahn II'],
 ['Jägerwaldbahn','Kaiserfelsbahn'],
 ['Wettersteinbahn','Muldenlift'],
 ['Kaiserbodenlift','Weltcup'],
 ['Dorfbahn St. Jakob','Dorfalmbahn','Übungshanglift'],
 ['Spitzalmbahn','Steinkopfbahn','Steinalmlift'],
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
 const p={id:'MA-'+String(seq-1).padStart(3,'0'),name,gender:female.includes(name.split(' ')[0])?'female':'male',department:props.team?.startsWith('patrol-')?'pistendienst':'seilbahnen',...props};
 model.nextId=seq;model.employees.push(p);return p;
}
function contractProps(s){return {season:s.name||s.season||'Winter '+s.start.slice(0,4),start:s.start,end:s.end};}
const isPermanentSlot=s=>s.role===M||s.permanent===true;
function seasonal(model,s){
 if(!seasonOK(s))throw Error('Bitte eine gültige Wintersaison aus der Saisonverwaltung wählen.');
 if(model.hirings.some(h=>s.start<=h.end&&s.end>=h.start))throw Error('Für diesen Zeitraum sind bereits Saisonkräfte eingestellt. Bestehende Verträge bleiben unverändert.');
 let count=0;
 for(const t of teams)for(const slot of t.slots.filter(a=>!isPermanentSlot(a))){addPerson(model,{...slot,team:t.id,employment:'seasonal',...contractProps(s)});count++;}
 model.hirings.push({...contractProps(s),count});
 return model;
}
function initialize(s,day){
 if(!seasonOK(s)||!dayOK(day))throw Error('Wintersaison oder Datum ungültig.');
 const model={version:1,structureVersion:STRUCTURE_VERSION,nextId:1,anchor:s.start,trainingRotationMonths:2,employees:[],hirings:[],rules:{shiftStart:'07:00',regularEnd:'17:00',lunchStart:'11:30',lunchEnd:'14:00',lunchMinutes:60,weatherStandbyUntil:'14:00',eveningOvertime:true}};
 for(const t of teams)for(const slot of t.slots.filter(isPermanentSlot))addPerson(model,{...slot,team:t.id,employment:'permanent',start:s.start});
 for(const [i,units] of leadership.entries())addPerson(model,{role:'leader',qualification:'technician',employment:'permanent',phase:mod(i*2,6),home:'Betriebsleitung',start:s.start,units:[...units]});
 for(let i=0;i<8;i++){const year=Number(s.start.slice(0,4))-(16+i%5);addPerson(model,{role:'apprentice',qualification:'station',stationTrained:true,birthDate:year+'-'+['02','04','06','08','10','12','03','09'][i]+'-15',employment:'training',phase:mod(i*2,6),trainingIndex:i,trainingStart:s.start,home:'Ausbildung'});}
 return seasonal(model,s);
}
// Upgrade in place conceptually, preserving names/IDs where the new structure
// permits it. Former records are archived separately, never counted in staffing.
function restructure(model,settings,day){
 if(!model||model.structureVersion===STRUCTURE_VERSION)return model;
 if(model.structureVersion===3){
  const out=JSON.parse(JSON.stringify(model));
  out.nextId=Math.max(Number(out.nextId)||1,...out.employees.map(e=>Number(String(e.id).replace('MA-',''))+1||1));
  if(!out.employees.some(e=>e.team==='dorfbahn'))for(const slot of teamById('dorfbahn').slots)addPerson(out,{...slot,team:'dorfbahn',employment:'permanent',start:day});
  const leader=out.employees.find(e=>e.role==='leader'&&e.units?.includes('Dorfalmbahn'));
  const other=out.employees.find(e=>e.role==='leader'&&e.units?.includes('Spitzalmbahn'));
  if(leader&&!leader.units.includes('Dorfbahn St. Jakob')){
   if(other&&leader.units.includes('Steinalmlift')&&!other.units.includes('Steinalmlift')){leader.units=leader.units.filter(n=>n!=='Steinalmlift');other.units.push('Steinalmlift');}
   leader.units.push('Dorfbahn St. Jakob');
  }
  out.structureVersion=STRUCTURE_VERSION;return out;
 }
 const seasons=(settings?.seasons||[]).filter(seasonOK);
 const oldH=(model.hirings||[]).map(h=>({...h,type:'winter',name:h.season}));
 const season=seasons.find(s=>s.start<=day&&day<=s.end)||oldH.find(s=>s.start<=day&&day<=s.end)||seasons.find(s=>s.end>=day)||oldH.at(-1);
 if(!season)throw Error('Wintersaison für die Personalumstellung fehlt.');
 const template=initialize(season,day),out=JSON.parse(JSON.stringify(model));
 out.structureVersion=STRUCTURE_VERSION;out.employees=[];out.hirings=template.hirings;out.nextId=Math.max(Number(model.nextId)||1,...model.employees.map(e=>Number(String(e.id).replace('MA-',''))+1||1));
 const used=new Set(),existing=model.employees;
 const pick=(target,when,strictSeason=false)=>{
  const candidates=existing.filter(e=>!used.has(e.id)&&(target.role==='leader'?e.role==='leader':target.role==='apprentice'?e.role==='apprentice':e.team===target.team&&e.role!=='leader'&&e.role!=='apprentice')&&(!strictSeason||e.employment==='seasonal'&&e.start===when)&&(!when||target.employment!=='seasonal'||e.employment!=='seasonal'||e.start<=when&&when<=e.end));
  return candidates.sort((a,b)=>{const rank=e=>Number(e.employment!==target.employment)*10+Number(e.role!==target.role)*5+Number(e.home!==target.home)*2+Number(e.phase!==target.phase);return rank(a)-rank(b)||a.id.localeCompare(b.id);})[0];
 };
 const add=(target,when,strict=false)=>{
  const e=pick(target,when,strict),{id,name,gender,...props}=target;
  if(e){used.add(e.id);const person={...e,...props,id:e.id,name:e.name,gender:e.gender||gender};if(props.employment==='permanent'){person.start=e.employment==='permanent'?e.start:season.start;delete person.end;delete person.season;}if(e.birthDate&&props.role==='apprentice')person.birthDate=e.birthDate;out.employees.push(person);}
  else addPerson(out,props);
 };
 // Prematch all current positions before other contracts.
 for(const target of template.employees)add(target,season.start);
 for(const h of oldH.filter(h=>h.start>season.end).sort((a,b)=>a.start.localeCompare(b.start))){
  const fresh={employees:[],hirings:[],nextId:1};seasonal(fresh,h);for(const t of fresh.employees)add(t,h.start,true);out.hirings.push(fresh.hirings[0]);
 }
 // Expired contracts and former central employees remain available in the archive.
 out.structureArchive={date:day,formerEmployees:existing.filter(e=>!used.has(e.id)),previousEmployees:existing.map(e=>({...e})),previousHirings:model.hirings||[]};
 // Avoid accidental collisions of generated and retained names.
 const names=new Set();for(const e of out.employees){if(names.has(e.name)){e.name+=' ('+e.id+')';}names.add(e.name);}
 return out;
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
 const people=rows(model,day,{getStatus}),regular=people.filter(p=>!['leader','apprentice'].includes(p.role)),patrol=regular.filter(isPatrol),station=regular.filter(p=>!isPatrol(p));
 const byTeam=teams.map(t=>{
  const roster=people.filter(p=>p.assignedTeam===t.id),staff=roster.filter(p=>p.role!=='apprentice'),working=staff.filter(p=>p.status==='duty');
  return {team:t,staff:staff.length,duty:working.length,machinists:working.filter(p=>p.role===M).length,free:staff.filter(p=>p.status==='free').length,absent:staff.filter(p=>['vacation','sick'].includes(p.status)).length,apprentices:roster.filter(p=>p.role==='apprentice'&&p.status==='duty').length};
 });
 return {regular:regular.length,stationRegular:station.length,patrol:patrol.length,patrolDuty:patrol.filter(p=>p.status==='duty').length,central:0,centralDuty:0,duty:regular.filter(p=>p.status==='duty').length,free:regular.filter(p=>p.status==='free').length,vacation:regular.filter(p=>p.status==='vacation').length,sick:regular.filter(p=>p.status==='sick').length,permanent:people.filter(p=>p.employment==='permanent').length,seasonal:people.filter(p=>p.employment==='seasonal').length,leaders:people.filter(p=>p.role==='leader').length,leadersDuty:people.filter(p=>p.role==='leader'&&p.status==='duty').length,apprentices:people.filter(p=>p.role==='apprentice').length,apprenticesDuty:people.filter(p=>p.role==='apprentice'&&p.status==='duty').length,planned:0,minimum:teams.filter(t=>!t.support&&!t.planned).reduce((n,t)=>n+t.minimum,0),byTeam};
}
g.OperationsPersonnel={roles,employment,teams,leadership,dayOK,nextDay,seasonOK,teamById,initialize,hireSeason,restructure,active,duty,firstFree,assignedTeam,rows,summarize,female,male,departments,departmentOf,departmentName,canLiftWork,canDrive,eligible,qualification,roleLabel,age,isPatrol,dragTeams,fixedTeams,STRUCTURE_VERSION};
})(typeof window==='undefined'?globalThis:window);
