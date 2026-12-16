const assert=require('node:assert/strict');require('../js/operations-rules.js');require('../js/operations-evening.js');require('../js/operations-planner.js');const R=globalThis.OperationsRules;
const x={id:'a',name:'Rodelbahn Kaiserstein',type:'offer',status:'closed',technical_fault:true,technical_status:'closed',technical_estimate:'time',technical_day:'2026-12-15',technical_until:'13:00:00',operating_hours:'08:30–16:30'};
const w={day:'2026-12-15',hour:13,minute:0,gust:0,nextGust:0,direction:0,code:0,visibility:30000,snow:200,valleySnow:200};const s={main:true,demand:'veryhigh'};
const r=R.evaluate([x],w,s);assert.equal(r[0]?.faultReopen,true);assert.equal(globalThis.OperationsPlanner.plan({now:{...w,weekday:2},items:[x],recs:r,settings:s,weather:w}).actions[0]?.faultReopen,true);
for(const v of [{...w,hour:12},{...w,hour:17},{...w,gust:130},{...w,valleySnow:0}])assert.equal(R.evaluate([x],v,s).some(r=>r.faultReopen),false);
assert.equal(R.evaluate([{...x,technical_until:null}],w,s).some(r=>r.faultReopen),false);assert.equal(R.evaluate([x],w,{...s,locks:{a:true}}).some(r=>r.faultReopen),false);console.log('Expired fault checks passed');
