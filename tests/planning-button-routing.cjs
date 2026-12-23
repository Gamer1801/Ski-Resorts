const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(process.env.OPERATIONS_JS||path.join(__dirname,'../js/operations.js'),'utf8');
const formCode=source.slice(source.indexOf('const eveningGroups='),source.indexOf('function render(){'));
const runAndClickCode=source.slice(source.indexOf('async function run(fn)'),source.indexOf("root.addEventListener('change',e=>{const el=e.target,k=el.dataset.setting"));
const handlers={};
let db={mode:'auto',serverVerified:true,dayHours:{'2026-12-31':{start:'',end:'13:00'}},evening:{kaiserstein:{mode:'auto',days:[6]},rodel:{mode:'auto',dates:{'2026-12-24':false},dateReasons:{'2026-12-24':'betrieblich'}}},other:'intact'};
let saves=0,renders=0,failNext=false;
const weekly={id:'evening-form',querySelector(sel){
 const id=sel.match(/"([^"]+)"/)[1];
 return {querySelector(s){const name=s.match(/"([^"]+)"/)[1];return {value:name==='start'?'17:30':name==='end'?'20:30':id==='kaiserstein'?'auto':'off',checked:true}},
 querySelectorAll(){return [3,6].map(value=>({value}))}};
}};
const special={id:'evening-date-form',elements:{date:{value:'2026-12-23'},kaiserstein:{value:'regular'},jaegerwald:{value:'regular'},rodel:{value:'regular'}}};
const dayForm={id:'day-hours-form',elements:{date:{value:'2026-12-24'},start:{value:''},end:{value:'14:00'}}};
const dateFields={innerHTML:''};
const root={
 addEventListener(type,fn){(handlers[type]??=[]).push(fn)},
 querySelector(sel){return sel==='#evening-date-form'?special:sel==='#day-hours-form'?dayForm:sel==='#op-evening-date-fields'?dateFields:null},
 querySelectorAll(){return []}
};
require('../js/operations-rules.js');
const sandbox={root,settings:structuredClone(db),date:()=>'2026-12-23',esc:String,OperationsRules:globalThis.OperationsRules,
 successMessage:'',error:'',noticeDraftDirty:false,tab:'Abendbetrieb',busy:false,confirm:()=>true,render:()=>{renders++},q:async p=>{const r=await p;if(r.error)throw Error(r.error.message);return r.data},
 sb:{from(){return {select(){return {eq(){return {single:async()=>({data:{settings:structuredClone(db)}})}}}},update({settings}){return {eq:()=>({select:()=>({single:async()=>{
 if(failNext){failNext=false;return {error:{message:'Datenbankfehler'}}}
 db=structuredClone(settings);saves++;return {data:{settings:structuredClone(db)}};
 }})})}}}}}};
vm.createContext(sandbox);vm.runInContext(formCode,sandbox);vm.runInContext(runAndClickCode,sandbox);
function click(type,dataset={}){
 const b={type,dataset,form:type==='submit'&&!dataset.op?{}:null};
 const target={closest(sel){if(sel==='button')return b;if(sel==='[data-evening-day]')return dataset.eveningDay?b:null;if(sel==='[data-day-hours-date],[data-day-hours-reset]')return dataset.dayHoursDate||Object.hasOwn(dataset,'dayHoursReset')?b:null;return null}};
 for(const handler of handlers.click)handler({target});
}
function submit(form){for(const handler of handlers.submit)handler({target:form,preventDefault(){}})}
const settled=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 // A real click dispatches before native submission. The generic handler must not set busy
 // or rerender the form before that submission.
 click('submit');assert.equal(sandbox.busy,false,'generic click handler consumed native submit');submit(weekly);await settled();
 assert.equal(saves,1);assert.equal(db.evening.kaiserstein.start,'17:30');assert.deepEqual(db.evening.kaiserstein.days,[3,6]);
 assert.equal(db.evening.rodel.dates['2026-12-24'],false);assert.equal(db.evening.rodel.dateReasons['2026-12-24'],'betrieblich');assert.equal(db.other,'intact');
 // Date buttons have a dedicated handler. No generic render or busy flag.
 const rendered=renders;click('button',{eveningDay:'2026-12-25'});await settled();assert.equal(special.elements.date.value,'2026-12-25');assert.equal(renders,rendered);
 special.elements.rodel.value='weather';click('submit');submit(special);await settled();
 assert.equal(saves,2);assert.equal(db.evening.rodel.dates['2026-12-25'],false);assert.equal(db.evening.rodel.dateReasons['2026-12-25'],'witterungsbedingt');
 sandbox.tab='Tagesplan';click('button',{dayHoursDate:'2026-12-24'});assert.equal(dayForm.elements.date.value,'2026-12-24');
 dayForm.elements.end.value='14:00';click('submit');submit(dayForm);await settled();
 assert.equal(saves,3);assert.equal(db.dayHours['2026-12-24'].end,'14:00');assert.equal(db.dayHours['2026-12-31'].end,'13:00');
 // Failed write must not claim success or change saved settings.
 failNext=true;dayForm.elements.end.value='15:00';click('submit');submit(dayForm);await settled();
 assert.equal(saves,3);assert.equal(db.dayHours['2026-12-24'].end,'14:00');assert.match(sandbox.error,/Datenbankfehler/);
 click('submit',{op:'recommend'});await settled();assert.equal(sandbox.tab,'Empfehlungen','non-form operation button still routes');
 console.log('Planning button routing: native click→submit, weekly settings, exceptions, day hours and failed writes verified');
})().catch(err=>{console.error(err);process.exitCode=1});
