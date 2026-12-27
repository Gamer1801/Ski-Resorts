const assert=require('node:assert/strict'),fs=require('node:fs');
for(const f of ['operations-weather','operations-rules','operations-seasons','operations-demand','operations-priority','operations-planner','operations-evening','operations-personnel','operations-attendance','operations-staffing','operations-lifecycle'])require('../js/'+f);
const W=OperationsWeather,R=OperationsRules;
const day='2026-12-27';
const base={day,hour:11,minute:0,code:0,gust:10,direction:0,visibility:4000,snow:150,valleySnow:100,series:[]};
const items=[...Object.keys(R.lifts).map(name=>({id:name,name,type:'lift',status:'open'})),...Object.keys(R.snow).map(name=>({id:name,name:'Piste '+name,type:'piste',status:'open'}))];
const settings={main:true,weekend:true,demand:'high'};
const target=(name,w,s,source=items)=>R.evaluate(source,w,s).find(r=>r.id===name)?.to??source.find(x=>x.id===name).status;
for(const code of [0,1,2,3,71,73,85])assert.equal(target('16a',{...base,code},settings),'open','code '+code);
for(const code of [45,48,61,65,66,67,75,77,86,95])assert.equal(target('16a',{...base,code},settings),'closed','code '+code);
assert.equal(target('16a',{...base,code:71,visibility:999},settings),'closed');
assert.equal(target('16a',{...base,code:71,snow:79},settings),'closed');
assert.equal(target('16a',{...base,code:71,snow:85},{...settings,main:false,weekend:false}),'closed');
assert.equal(target('16a',{...base,code:71,snow:100},{...settings,main:false,weekend:false}),'open');
assert.equal(target('3',{...base,code:71},settings),'closed');
const legacy={weatherProfiles:{'Kaisersteinbahn I':{min:1760,max:1950,limit:4}}};
assert.equal(W.profile('Kaisersteinbahn I',legacy).talLimit,8);assert.equal(W.profile('Kaisersteinbahn I',legacy).bergLimit,8);
const specific={...settings,weatherProfiles:{'Kaisersteinbahn I':{min:1760,max:1950,limit:4,talLimit:3,bergLimit:7,snowfallProfileVersion:2}}};
const bands=W.elevations.map(e=>({elevation:e,points:Array.from({length:24},(_,h)=>({t:day+'T'+String(h).padStart(2,'0')+':00',snowfall:h===11?(e===1760?4:e===1950?5:0):0,gust:10,temp:-5,visibility:2000}))}));
let w={...base,weatherBands:bands};
let q=W.restriction('Kaisersteinbahn I',w,specific,day,660);
assert.equal(q.bad,true);assert.equal(q.station,'Talstation');assert.equal(q.stations[1].station,'Bergstation (Mittelstation)');assert.equal(q.stations[1].bad,false);
let rec=R.evaluate(items,w,specific).find(r=>r.id==='Kaisersteinbahn I');
assert.equal(rec.reason,'Starker Schneefall');assert.match(rec.detail,/Talstation/);assert.match(rec.detail,/Bergstation.*5 cm\/h/);
const swapped={...specific,weatherProfiles:{'Kaisersteinbahn I':{min:1760,max:1950,talLimit:7,bergLimit:4,snowfallProfileVersion:2}}};
q=W.restriction('Kaisersteinbahn I',w,swapped,day,660);assert.equal(q.station,'Bergstation (Mittelstation)');assert.equal(q.stations[0].bad,false);
const manual={...specific,override:{snowfall:4}};
assert.equal(W.restriction('Kaisersteinbahn I',w,manual,day,660).stations[1].value,4);
// Route peak remains assessed between stations, and missing values stay unknown.
const route={...settings,weatherProfiles:{Wettersteinbahn:{min:1760,max:2345,talLimit:5,bergLimit:5,snowfallProfileVersion:2}}};
const spike={...w,weatherBands:bands.map(b=>({...b,points:b.points.map(p=>({...p,snowfall:b.elevation===2150?9:0}))}))};
assert.equal(W.restriction('Wettersteinbahn',spike,route,day,660).station,'Streckenabschnitt');
const partial={...w,weatherBands:bands.map(b=>b.elevation===1950?{...b,points:b.points.map(p=>({...p,snowfall:null}))}:b)};
q=W.restriction('Kaisersteinbahn I',partial,specific,day,660);assert.equal(q.bad,true);assert.equal(q.complete,false);assert.equal(q.stations[1].value,null);
// State-only forecast calculations must yield precisely the same target graph.
for(const code of [0,71,75,95])for(const gust of [10,70,120]){
 const weather={...w,code,gust};
 const normal=R.evaluate(items,weather,specific),fast=R.evaluate(items,weather,{...specific,_stateOnly:true});
 const compact=r=>r.map(x=>[x.id,x.to,x.ruleReason]);
 assert.deepEqual(compact(fast),compact(normal));assert.deepEqual(fast.connections,normal.connections);
}
const sql=fs.readFileSync('supabase/update-3.4c.sql','utf8');
assert.match(sql,/interval '90 seconds'/);assert.match(sql,/token=p_token AND expires_at>clock_timestamp\(\)/);
assert.match(sql,/FOR UPDATE/);assert.equal((sql.match(/PERFORM public.operations_assert_lease\(p_token\)/g)||[]).length,2);
assert.match(sql,/REVOKE ALL .* FROM PUBLIC,anon,authenticated/);
for(const f of ['operations-weather','operations-rules','operations-staffing','operations-lifecycle'])assert.equal(fs.readFileSync('js/'+f+'.js','utf8'),fs.readFileSync('supabase/functions/operations/'+f+'.js','utf8'));
const ui=fs.readFileSync('js/operations.js','utf8');assert.match(ui,/name="talLimit"/);assert.match(ui,/name="bergLimit"/);assert.match(ui,/busyEvaluationNotice/);
console.log('3.4c: 16a weather codes, snow/visibility/season, station thresholds and migration compatibility, route peak, unknown data, forecast equivalence and lease wiring passed');
// Render and save both independent limits through the real admin form handler.
const vm=require('node:vm');let submit,pending,savedSettings;
const formContext={OperationsWeather:W,settings:structuredClone({...specific,unrelated:'preserve'}),staffDirtyAt:0,successMessage:'',effective:()=>w,attendanceNow:()=>({day,minute:660}),esc:String,wxNum:(v,u)=>Number.isFinite(v)?v+' '+u:'–',field:()=>'',root:{addEventListener(type,fn){assert.equal(type,'submit');submit=fn;}},run(fn){pending=fn();},sb:{from(){return {select(){return {eq(){return {single:async()=>({settings:formContext.settings})}}}}}}},q:p=>p,save:async()=>{savedSettings=structuredClone(formContext.settings);}};
vm.createContext(formContext);vm.runInContext(ui.slice(ui.indexOf('function weatherProfilesPanel()'),ui.indexOf("root.addEventListener('submit',e=>{if(e.target.id!=='patrol-simulation-form')")),formContext);
(async()=>{
 const html=formContext.weatherProfilesPanel();assert.match(html,/Talstation – Schneefallgrenze/);assert.match(html,/Bergstation – Schneefallgrenze/);assert.match(html,/Bergstation \(Mittelstation\)/);
 submit({preventDefault(){},target:{dataset:{weatherProfile:'Kaisersteinbahn I'},elements:{min:{value:'1760'},max:{value:'1950'},talLimit:{value:'2.5'},bergLimit:{value:'6.5'}}}});await pending;
 assert.equal(savedSettings.weatherProfiles['Kaisersteinbahn I'].talLimit,2.5);assert.equal(savedSettings.weatherProfiles['Kaisersteinbahn I'].bergLimit,6.5);assert.equal(savedSettings.unrelated,'preserve');
 console.log('3.4c admin: station cards render and independent limits persist without overwriting existing settings');
})().catch(e=>{console.error(e);process.exitCode=1;});
