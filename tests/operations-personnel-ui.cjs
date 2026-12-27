const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
require('../js/operations-personnel.js');
require('../js/operations-attendance.js');
require('../js/operations-staffing.js');
require('../js/operations-personnel-print.js');
require('../js/operations-rules.js');
require('../js/operations-lifecycle.js');require('../js/operations-evening.js');require('../js/admin-overview.js');
const source=fs.readFileSync(path.join(__dirname,'../js/operations.js'),'utf8');
const fragment=source.slice(source.indexOf('let personnelDay='),source.indexOf('function render(){'));
const handlers={};
let db={other:'preserve',evening:{kaiserstein:{mode:'auto'}},seasons:[
 {type:'winter',name:'Winter 2026/27',start:'2026-12-01',end:'2027-04-30'},
 {type:'winter',name:'Winter 2027/28',start:'2027-12-01',end:'2028-04-30'}
]};
let saves=0,pending,printedHTML="",printCount=0;
db.demandProfile={holidays:'2026-12-24 bis 2027-01-06\n2027-12-24 bis 2028-01-06'};
const context={AdminOverview,OperationsRules,hour:()=>8,localTime:v=>v||'Noch nicht bewertet',window:{OperationsPersonnel,OperationsAttendance,OperationsStaffing,OperationsPersonnelPrint,OperationsLifecycle,open(){return {document:{open(){},write(html){printedHTML=html},close(){}},focus(){},print(){printCount++}}}},items:[],report:null,root:{addEventListener(t,fn){(handlers[t]??=[]).push(fn)}},settings:structuredClone(db),date:()=>'2026-12-23',nightParts:()=>({hour:8,minute:0}),esc:String,button:(t,a)=>t,successMessage:'',tab:'Personalverwaltung',render(){},run(fn){pending=fn()},q:async p=>{const r=await p;if(r.error)throw Error(r.error.message);return r.data},sb:{from(){return {select(){return {eq(){return {single:async()=>({data:{settings:structuredClone(db)}})}}}},update({settings}){return {eq:()=>({select:()=>({single:async()=>{db=structuredClone(settings);saves++;return {data:{settings:structuredClone(db)}}}})})}}}}}};
vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function evaluationInfo(){'),source.indexOf('const nightFormatter=')),context);vm.runInContext(fragment,context);
function click(dataset){for(const handler of handlers.click)handler({target:{closest(){return {dataset}}}})}
function change(dataset,value){for(const handler of handlers.change)handler({target:{dataset,value}})}
(async()=>{
 assert.match(context.renderPersonnelOverview(),/Personalstamm anlegen/);
 click({personnelAction:'hire'});await pending;
 assert.equal(saves,1);assert.ok(db.personnel.attendance);assert.equal(db.personnel.employees.length,98);assert.equal(db.other,'preserve');assert.equal(db.evening.kaiserstein.mode,'auto');
 assert.equal(context.tab,'Personalübersicht');assert.match(context.renderPersonnelStations(),/Weltcup/);assert.match(context.renderPersonnelDeployment(),/Stationsbesetzung/);assert.match(context.renderPersonnelAbsences(),/Urlaubsplanung/);
 click({personnelOpenTeam:'kaiser'});assert.equal(context.tab,'Dienstplan');assert.match(context.renderPersonnelSchedule(),/Anna Moser/);assert.match(context.renderPersonnelSchedule(),/Monat drucken/);change({personnelMonth:''},'2027-01');click({personnelAction:'print-month'});assert.equal(printCount,1);assert.match(printedHTML,/Januar 2027/);assert.match(printedHTML,/>31<br>/);assert.match(context.renderPersonnelLunch(),/Mittagsablöse/);assert.match(context.renderPersonnelAccounts(),/Urlaubskonten/);
 assert.match(context.renderPersonnelManagement(),/bereits Saisonkräfte eingestellt/);
 change({personnelSeason:''},'2027-12-01');click({personnelAction:'hire'});await pending;
 assert.equal(saves,2);assert.equal(db.personnel.hirings.length,2);
 assert.equal(OperationsPersonnel.summarize(db.personnel,'2027-12-23').regular,83);
 assert.equal(db.personnel.employees.filter(e=>e.employment==='seasonal'&&e.start==='2027-12-01').length,41);
 change({personnelRotation:''},'3');await pending;assert.equal(db.personnel.trainingRotationMonths,3);
 assert.equal(new Set(db.personnel.employees.map(e=>e.name)).size,db.personnel.employees.length);
 // Ensure private personnel remain in operations_state and no public rendering file changed.
 assert.ok(!source.includes('window.localStorage.personnel'));
 const worker=db.personnel.employees.find(e=>e.role==='machinist'&&!OperationsPersonnel.teamById(e.team).planned&&OperationsPersonnel.duty(db.personnel,e,'2026-12-23')==='duty');
 const form={id:'personnel-absence-form',elements:Object.fromEntries(Object.entries({kind:'sick',person:worker.id,start:'2026-12-23',end:'2026-12-24'}).map(([k,value])=>[k,{value}]))};
 for(const fn of handlers.submit)fn({target:form,preventDefault(){}});
 await pending;assert.equal(db.personnel.attendance.manualSick.length,1);assert.match(context.renderPersonnelAbsences(),new RegExp(worker.name));assert.match(context.renderPersonnelDeployment(),/Umverteilungen/);
 change({personnelSeason:''},'2026-12-01');click({personnelAction:'auto-leave'});await pending;
 assert.ok(db.personnel.attendance.leaves.length>0);assert.ok(db.personnel.attendance.vacationRuns.length===1);assert.equal(db.other,'preserve');

 // The new tab edits a draft, then saves only the selected date and private personnel data.
 click({personnelAction:'open-preplan'});assert.equal(context.tab,'Personalvorplanung');assert.match(context.renderPersonnelPreplan(),/2026-12-24/);
 change({preplanMode:'Weltcup'},'closed');change({preplanMode:'Kaiserfelsbahn'},'closed');
 assert.match(context.renderPersonnelPreplan(),/Ungespeicherte Änderungen/);assert.match(context.renderPersonnelPreplan(),/31\/31/);assert.equal(db.personnel.staffingPreplans,undefined);
 const countBefore=saves;click({personnelAction:'preplan-save'});await pending;
 assert.equal(saves,countBefore+1);assert.deepEqual(db.personnel.staffingPreplans['2026-12-24'],{'Weltcup':'closed','Kaiserfelsbahn':'closed'});assert.equal(db.other,'preserve');assert.equal(db.evening.kaiserstein.mode,'auto');
 assert.match(context.renderPersonnelPreplan(),/Vorplanung gespeichert/);click({personnelAction:'preplan-view'});assert.equal(context.tab,'Einsatzplanung');assert.match(context.renderPersonnelDeployment(),/31\/31/);
 click({personnelAction:'open-preplan'});change({preplanMode:'Weltcup'},'full');click({personnelAction:'preplan-discard'});assert.match(context.renderPersonnelPreplan(),/31\/31/);
 click({personnelAction:'preplan-lunch'});assert.equal(context.tab,'Mittagsablöse');assert.match(context.renderPersonnelLunch(),/gespeicherte Personalvorplanung/);
 const livePage=context.renderPersonnelLive();assert.match(livePage,/Aktueller Personaleinsatz/);assert.match(livePage,/98 von 98 Mitarbeitern/);
 assert.match(livePage,/op-live-person-card/);assert.doesNotMatch(livePage,/<table>/);assert.match(livePage,/Live-Stationsbesetzung/);
 const stationsPage=context.renderStationLive();assert.match(stationsPage,/op-station-lift/);assert.match(stationsPage,/Kaisersteinbahn I \+ II/);assert.match(stationsPage,/Mittelstation/);assert.match(stationsPage,/Maschinist/);assert.match(stationsPage,/Stand laut Einsatzmodell/);context.tab='Stationsbesetzung live';assert.equal(context.isStaffLiveTab(),true);

 const employee=db.personnel.employees.find(e=>OperationsPersonnel.isPatrol(e));
 click({personnelLivePerson:employee.id});assert.equal(context.tab,'Personal live');assert.match(context.renderPersonnelLive(),/op-live-detail/);assert.match(context.renderPersonnelLive(),new RegExp(employee.name));
 change({liveDepartment:''},'pistendienst');assert.match(context.renderPersonnelLive(),/24 von 98 Mitarbeitern/);
 click({personnelAction:'live-close'});assert.doesNotMatch(context.renderPersonnelLive(),/id="op-live-detail"/);
 assert.match(context.renderPersonnelLive(),/Lokale Vorschau/);assert.match(context.renderLifecycle(),/Betriebsstatus/);assert.doesNotMatch(context.renderLifecycle(),/lift-profile-form/);
 click({personnelLifecycleSelect:'Kaisersteinbahn I'});assert.equal(context.tab,'Anlagenablauf');assert.match(context.renderLifecycle(),/07:25/);assert.match(context.renderLifecycle(),/Erste Personalfahrt/);assert.match(context.renderLifecycleProfiles(),/lift-profile-form/);
 // The UI uses a fresh persisted snapshot rather than the local fallback.
 vm.runInContext("staffDirtyAt=0;staffLiveRow={day:'2026-12-23',updated_at:new Date().toISOString(),snapshot:window.OperationsLifecycle.build(settings.personnel,{day:'2026-12-23',minute:480},[],null,settings,null)}",context);
 assert.match(context.renderPersonnelLive(),/Supabase · Serverstand/);assert.match(context.renderStationLive(),/Supabase · Serverstand/);
 const profileForm={id:'lift-profile-form',dataset:{name:'Kaisersteinbahn I'},elements:{garage:{checked:true},staffRide:{checked:true},firstRide:{value:'07:30'},rideMinutes:{value:'10'},loadMinutes:{value:'10'},clearMinutes:{value:'10'},garageMinutes:{value:'20'},shutdownMinutes:{value:'10'}}};
 for(const fn of handlers.submit)fn({target:profileForm,preventDefault(){}});await pending;
 assert.equal(db.personnel.lifecycleProfiles['Kaisersteinbahn I'].firstRide,'07:30');assert.equal(db.other,'preserve');
 assert.equal(db.personnel.lifecycleProfiles['Kaisersteinbahn I'].loadMinutes,20);
 // A submit during a read is retained and uses a fresh personnel record after the read.
 context.busy=true;context.run.readBusy=true;
 profileForm.elements.loadMinutes.value='35';profileForm.elements.firstRide.value='07:20';
 for(const fn of handlers.submit)fn({target:profileForm,preventDefault(){}});
 assert.equal(context.run.pendingProfileSave.name,'Kaisersteinbahn I');
 assert.equal(db.personnel.lifecycleProfiles['Kaisersteinbahn I'].loadMinutes,20);
 context.busy=false;context.run.readBusy=false;
 const queued=context.run.pendingProfileSave;context.run.pendingProfileSave=null;context.saveLifecycleProfile(queued);await pending;
 assert.equal(db.personnel.lifecycleProfiles['Kaisersteinbahn I'].firstRide,'07:20');
 assert.equal(db.personnel.lifecycleProfiles['Kaisersteinbahn I'].loadMinutes,35);

 // Shared planner: bulk week edits, season rule, manual override and one write.
 click({personnelAction:'open-preplan'});click({preplanView:'season'});
 assert.match(context.renderPersonnelPreplan(),/Voraussichtlich ab/);
 change({preplanSeasonField:'target'},'unit:Weltcup');change({preplanSeasonField:'start'},'2026-12-26');change({preplanSeasonField:'end'},'2027-03-01');change({preplanSeasonField:'pattern'},'weekend');
 click({personnelAction:'preplan-season-apply'});assert.match(context.renderPersonnelPreplan(),/Ungespeicherte Änderungen/);
 click({preplanView:'week'});change({preplanBulk:'target'},'unit:Kaiserfelsbahn');change({preplanBulk:'days'},'weekend');change({preplanBulk:'mode'},'closed');click({personnelAction:'preplan-bulk'});
 click({personnelAction:'preplan-save'});await pending;
 assert.equal(db.personnel.staffingPlanIntegrated,true);assert.equal(db.personnel.staffingSeasons['2026-12-01'].Weltcup.pattern,'weekend');
 assert.equal(db.personnel.staffingPreplans['2026-12-26'].Kaiserfelsbahn,'closed');assert.equal(db.personnel.staffingPreplans['2026-12-27'].Kaiserfelsbahn,'closed');assert.equal(db.other,'preserve');
 click({preplanView:'week'});assert.match(context.renderPersonnelPreplan(),/op-plan-mobile/);assert.match(context.renderPersonnelPreplan(),/Vorwoche übernehmen/);
 // Save a changed season period directly with a pre-existing full-day override.
 change({preplanMode:'Weltcup',preplanCellDay:'2026-12-26'},'full');
 click({personnelAction:'preplan-save'});await pending;
 assert.equal(db.personnel.staffingPreplans['2026-12-26'].Weltcup,'full');
 click({preplanView:'season'});click({preplanSeasonEdit:'Weltcup'});
 change({preplanSeasonField:'start'},'2026-12-29');
 assert.match(context.renderPersonnelPreplan(),/Zeitraum speichern/);
 click({personnelAction:'preplan-season-save'});await pending;
 assert.equal(db.personnel.staffingSeasons['2026-12-01'].Weltcup.start,'2026-12-29');
 assert.equal(db.personnel.staffingPreplans['2026-12-26'].Weltcup,'full');
 assert.equal(OperationsStaffing.planMode(db.personnel,'2026-12-26','Weltcup',db),'closed');
 click({preplanView:'week'});
 const closedCell=context.planCell(db.personnel,{name:'Weltcup'},'2026-12-26',true);
 assert.match(closedCell,/Zu · Saison/);assert.match(closedCell,/29.12.2026/);assert.doesNotMatch(closedCell,/<select/);
 change({preplanMode:'Weltcup',preplanCellDay:'2026-12-27'},'full');
 assert.doesNotMatch(context.renderPersonnelPreplan(),/Ungespeicherte Änderungen/);
 assert.match(context.renderOverview(),/Betriebsfunkbuch/);assert.match(context.renderOverview(),/Letzte Bewertung/);assert.match(context.renderOverview(),/Kaiserstein macht Nachtpause/);assert.match(context.renderOverview(),/Interner Tagesbericht/);
 assert.match(context.renderRadioLog(),/Interne Funkmeldung/);
 assert.match(context.renderPatrol(),/Pisten- und Rettungsdienst/);assert.match(context.renderPatrol(),/patrol-job-form/);assert.match(context.renderPatrol(),/St. Jakob/);
 assert.match(context.renderPersonnelSchedule(),/Abenddienste/);assert.match(printedHTML,/Nachtski/);
 // Overview uses the same newest entries as the full radio book, including preparation and loading.
 context.OperationsSymbols=require('../js/operations-symbols.js');
 vm.runInContext(`staffLiveRow={day:date(),updated_at:'2000-01-01T00:00:00Z',snapshot:{lifts:[{name:'Testanlage',events:[
 {minute:430,phase:'staffRide'},{minute:440,phase:'preparation'},{minute:445,phase:'loading'},
 {minute:450,phase:'ready'},{minute:470,phase:'operation'},{minute:490,phase:'weather'}
 ]}]}}`,context);
 const allRadio=context.radioEntries(vm.runInContext('staffLiveRow.snapshot',context),'2026-12-23');
 const dashboard=context.renderOverview(),section=dashboard.slice(dashboard.indexOf('Betriebsfunkbuch'),dashboard.indexOf('Betriebsfunkbuch')+10000);
 const recent=section.slice(0,section.indexOf('</article>'));
 assert.ok((recent.match(/class="op-radio-row"/g)||[]).length<=5);
 assert.match(recent,/Beschickung läuft/);assert.match(recent,/In Betrieb/);
 assert.doesNotMatch(recent,/Personalfahrt läuft/);assert.doesNotMatch(recent,/Betriebsvorbereitung/);assert.match(recent,/op-symbol/);
 vm.runInContext("radioKind='all'",context);
 assert.match(context.renderRadioLog(),/Personalfahrt läuft/);assert.equal(allRadio.length,6);
 vm.runInContext(`staffLiveRow.snapshot.logEvents=[
 {minute:480,key:'pistendienst-start-net-up-Testanlage',kind:'summary',source:'Testanlage',body:'Einstiegsnetze aufstellen'},
 {minute:481,key:'helikopter-test',kind:'summary',source:'Piste 1',body:'Hubschraubereinsatz gemeldet'},
 {minute:482,key:'ablöse-wartet-A',kind:'summary',source:'Personal',body:'Mittagsablöse noch unterwegs'}
 ]`,context);
 click({radioFilter:'important'});
 assert.doesNotMatch(context.renderRadioLog(),/Einstiegsnetze aufstellen/);
 assert.match(context.renderRadioLog(),/Hubschraubereinsatz gemeldet/);
 assert.match(context.renderRadioLog(),/Mittagsablöse noch unterwegs/);
 click({radioFilter:'patrol'});
 assert.match(context.renderRadioLog(),/Einstiegsnetze aufstellen/);
 assert.match(context.renderRadioLog(),/Hubschraubereinsatz gemeldet/);
 assert.doesNotMatch(context.renderRadioLog(),/Mittagsablöse noch unterwegs/);
 click({radioFilter:'all'});
 assert.match(context.renderRadioLog(),/Einstiegsnetze aufstellen/);
 assert.match(context.renderRadioLog(),/Mittagsablöse noch unterwegs/);
 const newest=context.renderOverview().split('Betriebsfunkbuch')[1].split('</article>')[0];
 assert.doesNotMatch(newest,/Einstiegsnetze aufstellen/);
 assert.match(newest,/Hubschraubereinsatz gemeldet/);

 assert.match(context.renderPersonnelPreplan(),/op-symbol/);
 // The dangerous global action is no longer prominent. Test a completed day
 // snapshot and cancellation/confirmation without writing live data.
 assert.doesNotMatch(context.renderOverview(),/Alle in den Feierabend/);
 assert.match(context.renderPersonnelLive(),/Sondermaßnahmen/);
 vm.runInContext("staffDirtyAt=0;staffLiveRow={day:date(),updated_at:new Date().toISOString(),snapshot:window.OperationsLifecycle.build(settings.personnel,{day:date(),minute:480},[],null,settings,null)};staffLiveRow.snapshot.lifts.forEach(l=>{l.phase='finished'});",context);
 let decision=false;
 context.window.confirm=()=>decision;
 const writes=saves;
 click({personnelAction:'duty-end-now'});assert.equal(saves,writes);
 decision=true;click({personnelAction:'duty-end-now'});await pending;
 assert.equal(db.personnel.manualDutyEnd.day,'2026-12-23');assert.equal(saves,writes+1);
 assert.match(context.renderOverview(),/Einen schönen Feierabend!/);
 assert.match(context.dutyEndControl(db.personnel,{day:'2026-12-23',minute:480},null),/Dienstende aufheben/);
 assert.equal(context.currentLifecycle(db.personnel,{day:'2026-12-23',minute:480}).snapshot.rows.filter(r=>!['off','free','sick','vacation'].includes(r.kind)).length,0);
 click({personnelAction:'duty-end-reset'});await pending;
 assert.equal(db.personnel.manualDutyEnd,undefined);assert.equal(saves,writes+2);
 const currentStaffing=context.window.OperationsStaffing;
 context.window.OperationsStaffing={...currentStaffing,planMode:undefined};
 assert.match(context.renderPersonnelPreplan(),/operations-staffing.js unvollständig/);
 assert.match(context.renderPersonnelPreplan(),/view-reload/);
 context.window.OperationsStaffing={...currentStaffing,planningUnits(){throw Error('Test-Fehler')}};
 const broken=context.renderPersonnelPreplan();
 assert.match(broken,/Test-Fehler/);assert.match(broken,/preplan-recover/);
 context.window.OperationsStaffing={...currentStaffing,deployment(){throw Error('Tagesvorschau fehlgeschlagen')}};
 assert.match(context.renderPersonnelPreplan(),/Personalvorschau gerade nicht verfügbar/);
 assert.match(context.renderPersonnelPreplan(),/op-plan-mobile/);
 click({preplanView:'season'});
 assert.match(context.renderPersonnelPreplan(),/Voraussichtlich ab/);
 assert.doesNotMatch(context.renderPersonnelPreplan(),/Tagesvorschau fehlgeschlagen/);
 click({preplanView:'week'});
 context.window.OperationsStaffing=currentStaffing;
 assert.match(context.renderPersonnelPreplan(),/Betriebszeitraum|Vorplanung gespeichert/);
 const currentLifecycle=context.window.OperationsLifecycle;
 context.window.OperationsLifecycle={...currentLifecycle,accessPlan:undefined};
 assert.match(context.renderLifecycleProfiles(),/operations-lifecycle.js unvollständig/);
 assert.match(context.renderLifecycleProfiles(),/view-retry/);
 context.window.OperationsLifecycle=currentLifecycle;
 for(const name of ['Schartenlift','Steinkopfbahn','Hochkopflift']){
   change({lifecycleSelect:''},name);
   const html=context.renderLifecycleProfiles();
   assert.match(html,/Dorfalmbahn → Spitzalmbahn/);
   assert.match(html,/Personalfahrt Spitzalmbahn/);
 }

 vm.runInContext('staffLiveRow=null',context);
 assert.match(context.renderLifecycle(),/op-lift-name/);assert.match(context.renderLifecycle(),/<span>Kaisersteinbahn I<\/span>/);

 const sql=fs.readFileSync(path.join(__dirname,'../supabase/update-3.1h-funkbuch.sql'),'utf8');
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);assert.match(sql,/WITH CHECK \(public.is_resort_admin\(\) AND created_by=auth.uid\(\)\)/);
 assert.match(source,/data-tab="Anlagenprofile"/);assert.match(source,/op-menu-main/);
 console.log('Personnel UI: initial hiring, automatic names, persistence, date views, later-season renewal and rotation passed');
})().catch(err=>{console.error(err);process.exitCode=1});
