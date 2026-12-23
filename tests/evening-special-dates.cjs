const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const baseDir=path.join(__dirname,'..');
function verify(dir){
 const g={};vm.createContext(g);
 for(const name of ['operations-rules.js','operations-evening.js','operations-planner.js'])vm.runInContext(fs.readFileSync(path.join(dir,name),'utf8'),g);
 const plan=g.OperationsPlanner.plan;
 const items=[['Kaisersteinbahn I','lift'],['Jägerwaldbahn','lift'],['3','piste'],['3a','piste'],['1','piste'],['Rodelbahn Kaiserstein','offer'],['Rodelbahn Almspitzhaus','offer']].map(([name,type],id)=>({name,type,id,status:'open',night_enabled:true,night_start:'17:00',night_end:type==='offer'?'21:00':'20:00'}));
 const weather={gust:10,direction:0,code:0,snow:100,valleySnow:100};
 const settings={evening:{kaiserstein:{mode:'on'},jaegerwald:{mode:'on'},rodel:{mode:'on',dates:{'2026-12-24':false},dateReasons:{'2026-12-24':'betrieblich'}}}};
 const run=(day,hour=10,opts={})=>plan({now:{day,hour,minute:0,weekday:new Date(day+'T12:00Z').getUTCDay()},items,recs:[],settings,weather,...opts});
 const before=run('2026-12-23'), holiday=run('2026-12-24'), after=run('2026-12-25');
 assert.equal(before.nightSled,true);assert.equal(before.eveningNotice,'');
 assert.equal(holiday.nightSled,false);assert.equal(holiday.nightSki,true);
 assert.match(holiday.eveningNotice,/Das Nachtrodeln auf der Rodelbahn Kaiserstein muss heute leider aus betrieblichen Gründen entfallen\./);
 assert.equal(holiday.actions.length,0);
 assert.equal(holiday.nightActions.find(a=>a.id===5).enabled,false);
 assert.equal(holiday.nightActions.some(a=>a.id<5&&!a.enabled),false);
 assert.equal(items[5].status,'open');
 assert.equal(after.nightSled,true);assert.equal(after.eveningNotice,'');
 assert.equal(run('2026-12-24',21).eveningNotice,'');
 assert.equal(run('2026-12-24',18,{previous:holiday}).eveningNotice,holiday.eveningNotice);
 const weatherSettings=JSON.parse(JSON.stringify(settings));weatherSettings.evening.rodel.dateReasons['2026-12-24']='witterungsbedingt';
 assert.match(run('2026-12-24',10,{settings:weatherSettings}).eveningNotice,/witterungsbedingt entfallen/);
 const restored=JSON.parse(JSON.stringify(settings));restored.evening.rodel.dates={};restored.evening.rodel.mode='off';
 assert.equal(run('2026-12-24',10,{settings:restored,previous:holiday}).eveningNotice,'');
 restored.evening.rodel.dates={'2026-12-24':true};
 assert.equal(run('2026-12-24',10,{settings:restored}).nightSled,true);
 assert.equal(run('2026-12-24',10,{settings:restored,weather:{...weather,gust:125}}).nightSled,false);
 // Dates already present in prior versions remain valid (default reason: operational).
 delete settings.evening.rodel.dateReasons;
 assert.match(run('2026-12-24').eveningNotice,/betrieblichen Gründen/);
}
verify(path.join(baseDir,'js'));
verify(path.join(baseDir,'supabase/functions/operations'));
console.log('Special dates: browser and server – date precedence, date isolation, reasons, marker-only changes, restoration, and safety passed');
