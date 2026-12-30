const assert=require('node:assert/strict'),fs=require('node:fs');
require('../js/operations-weather'); require('../js/operations-rules');
const R=OperationsRules,day='2026-12-30';
const items=[...Object.keys(R.lifts).map(name=>({id:name,name,type:'lift',status:'open',operating_hours:['Steinkopfbahn','Hochkopflift'].includes(name)?'09:00 – 16:00':'08:30 – 16:30'})),...Object.keys(R.snow).map(name=>({id:'p'+name,name,type:'piste',status:'open',operating_hours:'08:30 – 16:30'}))];
const settings={main:true,demand:'high',weekend:true};
const weather=(gustAt=()=>15)=>({day,hour:8,minute:30,gust:15,wind:10,direction:90,code:0,visibility:20000,snow:200,valleySnow:100,stepMinutes:15,series:Array.from({length:96},(_,i)=>({t:day+'T'+String(Math.floor(i/4)).padStart(2,'0')+':'+String(i%4*15).padStart(2,'0'),g:gustAt(i*15),wind:10,direction:90,code:0}))});
const forecast=(it=items,w=weather(),s=settings)=>R.schedule(it,w,s,R.evaluate(it,w,s));
const row=(f,id)=>f.find(r=>r.id===id);
let f=forecast();
for(const id of ['p15','p16','p16a','p17','p18','p19','p1','p2','p4','p5','p6','p12','p13','p14'])
 assert.deepEqual(row(f,id).segments,[{start:510,end:990}],id);
for(const id of ['Steinkopfbahn','Hochkopflift'])assert.deepEqual(row(f,id).segments,[{start:540,end:960}],id);
// A real storm temporarily closes pistes, then they can appear open again.
f=forecast(items,weather(t=>t>=600&&t<630?130:15));
for(const id of ['p15','p16','p17','p18','p19','p1','p2','p4','p12']) assert.deepEqual(row(f,id).segments,[{start:510,end:600},{start:630,end:990}],id);
// Planned pauses propagate to their dependent pistes, even in calm wind.
const paused={...settings,liftInterruptions:{[day]:['Steinkopfbahn','Hochkopflift'].map((name,i)=>({id:'pause'+i,name,start:600,end:660,garage:false}))}};
f=forecast(items,weather(),paused);
for(const id of ['p15','p16','p17','p18','p19'])assert.deepEqual(row(f,id).segments,[{start:510,end:600},{start:660,end:990}],id);
assert.deepEqual(row(f,'p1').segments,[{start:510,end:990}]);
// Technical closures and intentionally locked pistes cannot be reopened by the forecast.
for(const mode of ['technical','lock','terminal']){
 const it=items.map(x=>['Steinkopfbahn','Hochkopflift'].includes(x.name)?{...x,status:'closed',...(mode==='technical'?{technical_fault:true,technical_status:'closed'}:{})}:x);
 const s={...settings,...(mode==='lock'?{locks:{Steinkopfbahn:true,Hochkopflift:true}}:mode==='terminal'?{_liveSnapshot:{day,lifts:['Steinkopfbahn','Hochkopflift'].map(name=>({name,closure:{terminal:true}}))}}:{})};
 f=forecast(it,weather(),s);
 for(const id of ['p15','p16','p17','p18','p19'])assert.deepEqual(row(f,id).segments,[],mode+' '+id);
}
// No phantom first segment if the forecast already blocks the regular start.
const storm=weather(t=>t<540?130:15);storm.gust=130;
f=forecast(items,storm);
assert.deepEqual(row(f,'p15').segments,[{start:540,end:990}]);
assert.equal(row(f,'p15').start,540);
assert.equal(fs.readFileSync('js/operations-rules.js','utf8'),fs.readFileSync('supabase/functions/operations/operations-rules.js','utf8'));
console.log('3.4p: regular differing hours, multi-window pistes both areas, technical/manual/locked closure, planned pause, real storm and later recovery');
