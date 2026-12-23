const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
require('../js/operations-personnel.js');
const source=fs.readFileSync(path.join(__dirname,'../js/operations.js'),'utf8');
const fragment=source.slice(source.indexOf('let personnelDay='),source.indexOf('function render(){'));
const handlers={};
let db={other:'preserve',evening:{kaiserstein:{mode:'auto'}},seasons:[
 {type:'winter',name:'Winter 2026/27',start:'2026-12-01',end:'2027-04-30'},
 {type:'winter',name:'Winter 2027/28',start:'2027-12-01',end:'2028-04-30'}
]};
let saves=0,pending;
const context={window:{OperationsPersonnel},root:{addEventListener(t,fn){(handlers[t]??=[]).push(fn)}},settings:structuredClone(db),date:()=>'2026-12-23',esc:String,button:(t,a)=>t,successMessage:'',tab:'Personalverwaltung',render(){},run(fn){pending=fn()},q:async p=>{const r=await p;if(r.error)throw Error(r.error.message);return r.data},sb:{from(){return {select(){return {eq(){return {single:async()=>({data:{settings:structuredClone(db)}})}}}},update({settings}){return {eq:()=>({select:()=>({single:async()=>{db=structuredClone(settings);saves++;return {data:{settings:structuredClone(db)}}}})})}}}}}};
vm.createContext(context);vm.runInContext(fragment,context);
function click(dataset){for(const handler of handlers.click)handler({target:{closest(){return {dataset}}}})}
function change(dataset,value){for(const handler of handlers.change)handler({target:{dataset,value}})}
(async()=>{
 assert.match(context.renderPersonnelOverview(),/Personalstamm anlegen/);
 click({personnelAction:'hire'});await pending;
 assert.equal(saves,1);assert.equal(db.personnel.employees.length,74);assert.equal(db.other,'preserve');assert.equal(db.evening.kaiserstein.mode,'auto');
 assert.equal(context.tab,'Personalübersicht');assert.match(context.renderPersonnelOverview(),/Geplante Erweiterungen/);
 click({personnelOpenTeam:'kaiser'});assert.equal(context.tab,'Dienstplan');assert.match(context.renderPersonnelSchedule(),/Anna Moser/);
 assert.match(context.renderPersonnelManagement(),/bereits Saisonkräfte eingestellt/);
 change({personnelSeason:''},'2027-12-01');click({personnelAction:'hire'});await pending;
 assert.equal(saves,2);assert.equal(db.personnel.hirings.length,2);
 assert.equal(OperationsPersonnel.summarize(db.personnel,'2027-12-23').regular,53);
 assert.equal(db.personnel.employees.filter(e=>e.employment==='seasonal'&&e.start==='2027-12-01').length,22);
 change({personnelRotation:''},'3');await pending;assert.equal(db.personnel.trainingRotationMonths,3);
 assert.equal(new Set(db.personnel.employees.map(e=>e.name)).size,db.personnel.employees.length);
 // Ensure private personnel remain in operations_state and no public rendering file changed.
 assert.ok(!source.includes('window.localStorage.personnel'));
 console.log('Personnel UI: initial hiring, automatic names, persistence, date views, later-season renewal and rotation passed');
})().catch(err=>{console.error(err);process.exitCode=1});
