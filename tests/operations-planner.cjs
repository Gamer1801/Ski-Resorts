const assert=require('node:assert/strict');require('../js/operations-rules.js');require('../js/operations-planner.js');require('../js/operations-evening.js');const plan=globalThis.OperationsPlanner.plan;
const r={id:1,name:'Wettersteinbahn',from:'open',to:'preparing',reason:'Wind'};
const base={now:{hour:10,minute:0,weekday:3},items:[],recs:[r],settings:{}};
assert.equal(plan(base).actions[0].to,'preparing');assert.equal(plan({...base,now:{hour:17,minute:0,weekday:3}}).actions.length,0);assert.equal(plan({...base,recs:[{...r,decision:'Ignoriert'}]}).actions.length,0);
const reopen={...base,recs:[{...r,from:'preparing',to:'open'}]};const first=plan(reopen);assert.equal(first.actions.length,0);assert.equal(plan({...reopen,now:{hour:10,minute:15,weekday:3},previous:first}).actions.length,1);
assert.equal(plan(base).nightSki,false);assert.equal(plan({...base,now:{hour:10,minute:0,weekday:4}}).nightSki,false);
const switchBase={...base,now:{hour:12,minute:0,weekday:6},items:[{name:'Kaisersteinbahn I',status:'open'},{name:'Kaisersteinbahn II',status:'open'}],recs:[],settings:{allowMiddaySwitch:true}};assert.equal(plan({...switchBase,previous:{drive:'Umlaufbetrieb'}}).transition.end,740);assert.equal(plan({...switchBase,now:{hour:12,minute:20,weekday:6},previous:plan({...switchBase,previous:{drive:'Umlaufbetrieb'}})}).drive,'Durchlaufbetrieb');console.log('9 planner assertions passed');
const nightItems=[{id:'a',name:'Kaisersteinbahn I',type:'lift',status:'open',night_enabled:false},{id:'b',name:'Rodelbahn Kaiserstein',type:'sled',status:'open',night_enabled:false},{id:'c',name:'Rodelbahn Almspitzhaus',type:'sled',status:'open',night_enabled:false}];
assert.deepEqual(plan({...base,items:nightItems}).nightActions.map(x=>x.id),[]);assert.deepEqual(plan({...base,items:nightItems,now:{hour:10,minute:0,weekday:4}}).nightActions.map(x=>x.id),[]);console.log('Night planning assertions passed');

const at=(hour,minute,name,operating_hours)=>plan({...base,now:{hour,minute,weekday:3},items:[{id:1,name,operating_hours}],recs:[{...r,name}]}).actions.length;assert.equal(at(8,45,'Wettersteinbahn'),0);assert.equal(at(8,45,'Spitzalmbahn'),1);assert.equal(at(16,10,'Wettersteinbahn'),0);assert.equal(at(16,10,'Spitzalmbahn'),1);assert.equal(at(9,15,'Wettersteinbahn','09:30 – 15:30 Uhr'),0);console.log('Individual hours passed');
const stormNight=plan({...base,items:nightItems.map(x=>({...x,night_enabled:true})),now:{hour:18,minute:0,weekday:3},weather:{gust:125,code:0,valleySnow:100}});assert.equal(stormNight.actions.length,0);assert.equal(stormNight.nightActions.find(x=>x.id==='b').enabled,false);assert.equal(stormNight.nightActions.find(x=>x.id==='a').enabled,false);console.log('Evening storm test passed');
const returning={...base,items:[{id:1,name:'Wettersteinbahn',type:'lift',status:'open'}],weather:{gust:30,direction:0,code:0}};assert.equal(plan(returning).returnOnly.length,1);assert.equal(plan({...returning,weather:{gust:125,direction:0,code:0}}).returnOnly.length,0);console.log('Return-only review tests passed');
const customItem={id:1,name:'Wettersteinbahn',operation_notice:{hours:'custom',day:'2026-12-15',start:'09:00',end:'19:00',status:'auto'}};
const customPlan=(hour,minute,item=customItem)=>plan({...base,items:[item],now:{day:'2026-12-15',hour,minute,weekday:2}});
assert.equal(customPlan(18,0).actions.length,1);
assert.equal(customPlan(18,0,{...customItem,technical_fault:true}).actions.length,0);
assert.equal(customPlan(18,0,{...customItem,operation_notice:{...customItem.operation_notice,day:'2026-12-16'}}).actions.length,0);
console.log('Extended hours and fault protection passed');

const restoreItem={id:1,name:'Frühstücksfahrt Kaisersteinbahn',type:'offer',status:'closed',notice_previous_status:'open',operating_hours:'17:00–20:00'};
const restoreInput={...base,items:[restoreItem],now:{hour:18,minute:0,weekday:3},recs:[{...r,from:'closed',to:'open',reason:'Ende der Betriebseinschränkung'}]};
const pending=plan(restoreInput);assert.equal(pending.actions.length,0);
const restored=plan({...restoreInput,now:{hour:18,minute:15,weekday:3},previous:pending});assert.equal(restored.actions.length,1);assert.equal(restored.actions[0].expectedPreviousStatus,'open');
assert.equal(plan({...restoreInput,items:[{...restoreItem,technical_fault:true}],previous:pending}).actions.length,0);
console.log('Restoration planner scenarios passed');
