const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
require('../js/operations-personnel.js');
require('../js/operations-attendance.js');
require('../js/operations-staffing.js');
require('../js/operations-personnel-print.js');
const source=fs.readFileSync(path.join(__dirname,'../js/operations.js'),'utf8');
const fragment=source.slice(source.indexOf('let personnelDay='),source.indexOf('function render(){'));
const handlers={};
let db={other:'preserve',evening:{kaiserstein:{mode:'auto'}},seasons:[
 {type:'winter',name:'Winter 2026/27',start:'2026-12-01',end:'2027-04-30'},
 {type:'winter',name:'Winter 2027/28',start:'2027-12-01',end:'2028-04-30'}
]};
let saves=0,pending,printedHTML="",printCount=0;
db.demandProfile={holidays:'2026-12-24 bis 2027-01-06\n2027-12-24 bis 2028-01-06'};
const context={window:{OperationsPersonnel,OperationsAttendance,OperationsStaffing,OperationsPersonnelPrint,open(){return {document:{open(){},write(html){printedHTML=html},close(){}},focus(){},print(){printCount++}}}},items:[],report:null,root:{addEventListener(t,fn){(handlers[t]??=[]).push(fn)}},settings:structuredClone(db),date:()=>'2026-12-23',nightParts:()=>({hour:8,minute:0}),esc:String,button:(t,a)=>t,successMessage:'',tab:'Personalverwaltung',render(){},run(fn){pending=fn()},q:async p=>{const r=await p;if(r.error)throw Error(r.error.message);return r.data},sb:{from(){return {select(){return {eq(){return {single:async()=>({data:{settings:structuredClone(db)}})}}}},update({settings}){return {eq:()=>({select:()=>({single:async()=>{db=structuredClone(settings);saves++;return {data:{settings:structuredClone(db)}}}})})}}}}}};
vm.createContext(context);vm.runInContext(fragment,context);
function click(dataset){for(const handler of handlers.click)handler({target:{closest(){return {dataset}}}})}
function change(dataset,value){for(const handler of handlers.change)handler({target:{dataset,value}})}
(async()=>{
 assert.match(context.renderPersonnelOverview(),/Personalstamm anlegen/);
 click({personnelAction:'hire'});await pending;
 assert.equal(saves,1);assert.ok(db.personnel.attendance);assert.equal(db.personnel.employees.length,104);assert.equal(db.other,'preserve');assert.equal(db.evening.kaiserstein.mode,'auto');
 assert.equal(context.tab,'Personalübersicht');assert.match(context.renderPersonnelStations(),/Weltcup/);assert.match(context.renderPersonnelDeployment(),/Stationsbesetzung/);assert.match(context.renderPersonnelAbsences(),/Urlaubsplanung/);
 click({personnelOpenTeam:'kaiser'});assert.equal(context.tab,'Dienstplan');assert.match(context.renderPersonnelSchedule(),/Anna Moser/);assert.match(context.renderPersonnelSchedule(),/Monat drucken/);change({personnelMonth:''},'2027-01');click({personnelAction:'print-month'});assert.equal(printCount,1);assert.match(printedHTML,/Januar 2027/);assert.match(printedHTML,/>31<br>/);assert.match(context.renderPersonnelLunch(),/Mittagsablöse/);assert.match(context.renderPersonnelAccounts(),/Urlaubskonten/);
 assert.match(context.renderPersonnelManagement(),/bereits Saisonkräfte eingestellt/);
 change({personnelSeason:''},'2027-12-01');click({personnelAction:'hire'});await pending;
 assert.equal(saves,2);assert.equal(db.personnel.hirings.length,2);
 assert.equal(OperationsPersonnel.summarize(db.personnel,'2027-12-23').regular,89);
 assert.equal(db.personnel.employees.filter(e=>e.employment==='seasonal'&&e.start==='2027-12-01').length,22);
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

 console.log('Personnel UI: initial hiring, automatic names, persistence, date views, later-season renewal and rotation passed');
})().catch(err=>{console.error(err);process.exitCode=1});
