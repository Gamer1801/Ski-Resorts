const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
function verify(dir){
 const g={};vm.createContext(g);
 for(const f of ['operations-rules.js','operations-evening.js','operations-planner.js'])vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),g);
 const r=g.OperationsRules,p=g.OperationsPlanner;
 const items=[
  {id:'lift',name:'Kaisersteinbahn I',type:'lift',status:'open',operating_hours:'08:30–16:30 Uhr',night_enabled:true,night_start:'17:00',night_end:'20:00'},
  {id:'3',name:'Weltcup Piste',type:'piste',status:'open',map_key:'kaiserstein:piste:3',night_enabled:true,night_start:'17:00',night_end:'20:00'},
  {id:'3a',name:'Talabfahrt',type:'piste',status:'open',map_key:'auto',night_enabled:true,night_start:'17:00',night_end:'20:00'},
  {id:'hut',name:'Manuelle Hütte',type:'hut',status:'open',operating_hours:'09:00–15:00 Uhr'},
  {id:'rodel',name:'Rodelbahn Kaiserstein',type:'offer',status:'open',night_enabled:true,night_start:'17:00',night_end:'21:00'},
  {id:'locked',name:'Gesperrtes Angebot',type:'offer',status:'open'},
  {id:'fault',name:'Technische Störung',type:'lift',status:'preparing',technical_fault:true},
  {id:'jaeger',name:'Jägerwaldbahn',type:'lift',status:'open',night_enabled:true,night_start:'17:00',night_end:'20:00'},
  {id:'1',name:'Waldabfahrt',type:'piste',status:'open',night_enabled:true,night_start:'17:00',night_end:'20:00'}
 ];
 const settings={mode:'auto',serverVerified:true,main:true,demand:'normal',locks:{locked:true},dayHours:{'2026-12-24':{start:'09:00',end:'14:00'}},evening:{kaiserstein:{mode:'on'},jaegerwald:{mode:'on'},rodel:{mode:'on',dates:{'2026-12-24':false}}}};
 const weather=(day,hour,minute=0,more={})=>({day,hour,minute,gust:10,code:0,direction:0,visibility:20000,snow:100,valleySnow:100,...more});
 const run=(day,hour,minute=0,more={},st=settings,it=items)=>{
  const w=weather(day,hour,minute,more);
  const recs=r.evaluate(it,w,st);
  if(recs.connections[0]==='closed')recs.push({id:'1',table:'ski_connections',name:'Kaiserstein → St. Jakob',from:'open',to:'closed',reason:'Skiverbindung'});
  return {recs,plan:p.plan({now:{day,hour,minute,weekday:new Date(day+'T12:00Z').getUTCDay()},items:it,recs,settings:st,weather:w}),w};
 };
 assert.equal(r.effectiveHours(items[0],weather('2026-12-23',13),settings).end,990);
 assert.equal(r.effectiveHours(items[0],weather('2026-12-24',13),settings).end,840);
 assert.equal(r.effectiveHours(items[0],weather('2026-12-24',13),settings).start,540);
 assert.equal(r.effectiveHours(items[0],weather('2026-12-25',13),settings).end,990);
 assert.equal(r.dayHoursNotice(settings,'2026-12-23'),'');
 assert.match(r.dayHoursNotice(settings,'2026-12-24'),/14:00/);
 const earlier=run('2026-12-24',8,59);assert.ok(earlier.plan.actions.some(x=>x.id==='lift'&&x.to==='closed'));
 const before=run('2026-12-24',13,59);assert.ok(!before.plan.actions.some(x=>x.dayHoursClosure));
 const after=run('2026-12-24',14);
 for(const id of ['lift','3','3a','hut','rodel','jaeger','1'])assert.ok(after.plan.actions.some(x=>x.id===id&&x.to==='closed'&&x.dayHoursClosure),id);
 assert.ok(after.plan.actions.some(x=>x.table==='ski_connections'&&x.to==='closed'));
 assert.ok(!after.plan.actions.some(x=>['locked','fault'].includes(x.id)));
 assert.ok(after.plan.nightActions.some(x=>x.id==='rodel'&&!x.enabled));
 assert.ok(!after.plan.nightActions.some(x=>['lift','3','3a','jaeger','1'].includes(x.id)&&!x.enabled));
 assert.match(after.plan.eveningNotice,/Nachtrodeln/);
 assert.equal(run('2026-12-24',14,0,{snowBlocked:true}).plan.actions.some(x=>x.dayHoursClosure),true);
 assert.equal(run('2026-12-25',14).plan.actions.some(x=>x.dayHoursClosure),false);
 const schedule=r.schedule(items,before.w,settings,before.recs).find(x=>x.id==='lift');
 assert.equal(schedule.regular.end,990);assert.equal(schedule.effectiveHours.end,840);
 const regularShort={...items[0],operating_hours:'09:30–13:00 Uhr'};
 assert.equal(r.effectiveHours(regularShort,before.w,settings).end,780);
 const manualUnknown=[{id:'m',name:'Manuelle Hütte',type:'hut',status:'closed',notice_previous_status:'open',operating_hours:'09:00–16:30 Uhr'}];
 assert.ok(r.evaluate(manualUnknown,weather('2026-12-25',10),settings).some(x=>x.to==='open'&&x.reason==='Ende der Betriebseinschränkung'));
 const onlyJ=JSON.parse(JSON.stringify(settings));onlyJ.evening.kaiserstein.dates={'2026-12-24':false};
 const j=run('2026-12-24',18,0,{},onlyJ);
 assert.match(j.plan.eveningNotice,/Skibus/);assert.ok(j.plan.nightActions.some(x=>x.id==='3'&&!x.enabled));assert.ok(!j.plan.nightActions.some(x=>x.id==='1'&&!x.enabled));
}
verify(path.join(root,'js'));verify(path.join(root,'supabase/functions/operations'));
console.log('Day hours and evening marker tests passed (browser/server)');
