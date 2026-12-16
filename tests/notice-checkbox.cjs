const assert=require('node:assert/strict');require('../js/operations-rules.js');const R=globalThis.OperationsRules;const w={day:'2026-12-16',hour:12};const item={name:'KaiserBob',operation_notice:{message:'Nur im Sommer',reason:'Intern'}};const line='Betriebshinweis: KaiserBob – Nur im Sommer';assert.equal(R.publicNoticeLines([item,item],w),line);assert.equal(R.publicNoticeLines([{...item,operation_notice:{...item.operation_notice,public:false}}],w),'');assert.equal(R.publicNoticeLines([{...item,operation_notice:{...item.operation_notice,public:true}}],w),line);assert.equal(R.publicNoticeLines([{...item,operation_notice:{...item.operation_notice,expiry:'2026-12-16T11:00'}}],w),'');assert.equal(R.publicNoticeLines([{...item,operation_notice:{...item.operation_notice,kind:'Technische Störung'}}],w),'');console.log('notice checkbox OK');
const weather={...w,gust:10,code:0,snow:200,valleySnow:200,visibility:30000,direction:0};const settings={main:true,weekend:true};
const bob={...item,id:'bob',type:'offer',status:'open',operation_notice:{message:'Nur im Sommer',public:false}};
const rec=[{id:'bob',to:'closed'}];
assert.equal(R.notice([bob],rec,weather,settings),'');
assert.match(R.notice([{...bob,operation_notice:null}],rec,weather,settings),/KaiserBob/);
assert.equal(R.notice([{...bob,operation_notice:{public:false}}],rec,weather,settings),'');
assert.match(R.notice([{...bob,operation_notice:{public:false,expiry:'2026-12-16T11:00'}}],rec,weather,settings),/KaiserBob/);
assert.match(R.notice([{...bob,technical_fault:true,technical_public:true}],rec,weather,settings),/technischen Störung/);
