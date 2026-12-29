const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const base=path.join(__dirname,'../supabase/functions/operations');
const raw=fs.readFileSync(path.join(base,'index.ts'),'utf8');
const NativeDate=Date;const now='2026-12-24T10:07:01Z';const day='2026-12-24';
class FixedDate extends NativeDate{constructor(...a){super(...(a.length?a:[now]));}static now(){return NativeDate.parse(now);}}
let handler,items=[],settings,old=null,failWeather=false,logs=[],releases=0,saved=null,staffLive=null,claimed=null,builds=0,writes=0,reportWrites=0,denyClaim=false,activeFetches=0,peakFetches=0,snowOverlapped=false,conditionOverlapped=false;
const result=data=>({data,error:null});
const db={auth:{getUser:async()=>result({user:{id:'test-admin'}})},rpc:async(name,params)=>{
 if(name==='operations_claim'){if(denyClaim||claimed)return result(false);claimed=params.p_token;return result(true);}
 assert.equal(params.p_token,claimed);
 if(name==='operations_release'){releases++;claimed=null;return result(true);}
 if(name==='operations_renew')return result(true);
 if(name==='operations_write_staff'){writes++;staffLive={day:params.p_day,snapshot:params.p_snapshot,updated_at:params.p_updated_at};return result(null);}
 if(name==='operations_write_report'){reportWrites++;saved=params.p_report;return result(params.p_actions===null?0:true);}
 throw Error('Unexpected RPC '+name);
},from(name){const rows=()=>({operations_state:{settings},operations_reports:old,resort_items:items,ski_connections:[{id:1,status:'closed'},{id:2,status:'closed'}],technical_fault_details:[],operation_notice_details:[],operations_staff_live:staffLive,admin_users:{user_id:'test-admin'}}[name]);
 const q={select(){return q},eq(){return q},lt(){return q},order(){return q},limit(){return q},single(){return q},maybeSingle(){return q},then(resolve){return Promise.resolve(result(rows())).then(resolve)},upsert(row){if(name==='operations_reports')saved=row.report;if(name==='operations_staff_live')staffLive=row;return Promise.resolve(result(null))}};return q;}};
const times=Array.from({length:72},(_,i)=>'2026-12-'+(24+Math.floor(i/24))+'T'+String(i%24).padStart(2,'0')+':00');
const hourly={time:times};for(const [key,val] of Object.entries({temperature_2m:-5,apparent_temperature:-9,wind_speed_10m:7,snowfall:0,weather_code:1,wind_direction_10m:270,wind_gusts_10m:12,visibility:30000,snow_depth:1}))hourly[key]=times.map(()=>val);
const minutely_15={time:[day+'T06:00',day+'T19:00',day+'T19:15',day+'T19:30',day+'T19:45'],wind_gusts_10m:[12,12,14,16,18],wind_speed_10m:[7,7,8,9,10],weather_code:[1,1,1,1,1],wind_direction_10m:[270,270,270,270,270]};
const ctx=vm.createContext({Date:FixedDate,Intl,performance,AbortSignal,URLSearchParams,Response,Request,crypto,structuredClone,console:{info(){},warn(...x){logs.push(x.join(' '))}},Deno:{env:{get:k=>k==='OPERATIONS_CRON_SECRET'?'test-secret':undefined},serve(fn){handler=fn}},createClient:()=>db,fetch:async()=>{activeFetches++;peakFetches=Math.max(peakFetches,activeFetches);await new Promise(r=>setTimeout(r,5));activeFetches--;return failWeather?new Response('',{status:503}):Response.json({hourly,minutely_15});},resolveSnowReport:async()=>{snowOverlapped||=activeFetches>=4;return {at:now,status:'fresh',snow:120,valleySnow:70};},resolveSnowCondition:async()=>{conditionOverlapped||=activeFetches>=4;return {condition:'good'};},snowForecast:()=>({})});
for(const [,file] of raw.matchAll(/^import ['"]\.\/(.*?)['"];/gm)) vm.runInContext(fs.readFileSync(path.join(base,file),'utf8'),ctx,{filename:file});
vm.runInContext(stripTypeScriptTypes(raw.replace(/^import .*;\n/gm,'')),ctx,{filename:'index.ts'});
const originalBuild=ctx.OperationsLifecycle.build;ctx.OperationsLifecycle.build=(...a)=>{builds++;return originalBuild(...a);};
const R=ctx.OperationsRules,P=ctx.OperationsPersonnel,A=ctx.OperationsAttendance,S=ctx.OperationsStaffing;
items=[...Object.keys(R.lifts).map(name=>({name,type:'lift'})),...Object.keys(R.snow).map(name=>({name,type:'piste'})),{name:'Weltcup',type:'lift'},{name:'Kaiserfelsbahn',type:'lift'}].map((x,i)=>({...x,id:String(i+1),status:'closed'}));
const season={name:'Winter',type:'winter',start:'2026-12-01',end:'2027-04-30',periods:[{type:'main',start:'2026-12-01',end:'2027-04-30'}]};
settings={seasons:[season],mode:'manual',override:{snow:100,valleySnow:70},demand:'high',personnel:A.upgrade(P.initialize(season,day),day,'test')};
settings.personnel=S.setPreplan(settings.personnel,day,{'Wettersteinbahn':'closed'},day,settings,true);
const normalPersonnel=settings.personnel;
const post=()=>handler(new Request('https://example.invalid/functions/v1/operations',{method:'POST',headers:{'x-operations-secret':'test-secret'}}));
(async()=>{
 let r=await post();let body=await r.json();assert.equal(r.status,200,JSON.stringify(body));assert.ok(saved.weather.planningSeries.length);assert.equal(saved.weather.series.length,96);assert.deepEqual(Array.from(saved.weather.series.slice(76,80),x=>x.g),[12,14,16,18]);assert.ok(new Set(saved.weather.series.slice(68,72).map(x=>x.g)).size>1);assert.ok(saved.weather.series.every(x=>Number.isFinite(x.wind)));assert.ok(saved.weather.planningSeries.every(x=>Number.isFinite(x.wind)));assert.equal(saved.weather.weatherBands.length,4);assert.deepEqual(Array.from(saved.weather.weatherBands,b=>b.elevation),[1760,1950,2150,2345]);assert.equal(staffLive.snapshot.version,8);assert.ok(staffLive.snapshot.stationGroups.length);assert.equal(releases,1);assert.equal(builds,2);assert.equal(writes,1);assert.equal(reportWrites,1);assert.ok(peakFetches>=5);assert.ok(snowOverlapped&&conditionOverlapped);
 old={report:{...saved,evaluatedAt:'2026-12-24T09:00:00Z'}};settings.mode='auto';settings.serverVerified=true;
 r=await post();body=await r.json();assert.equal(r.status,200,JSON.stringify(body));assert.equal(body.automaticWrites,true);assert.equal(releases,2);assert.equal(builds,4);assert.equal(writes,3);assert.equal(reportWrites,2);
 settings.mode='manual';settings.personnel=ctx.OperationsLifecycle.setDutyEnd(settings.personnel,{day,minute:590},true);failWeather=true;r=await post();body=await r.json();assert.equal(r.status,500);assert.equal(body.stage,'Wetterabruf');assert.match(body.error,/HTTP 503/);assert.match(logs.join('\n'),/Wetterabruf.*HTTP 503/);assert.equal(releases,3);assert.equal(staffLive.snapshot.manualDutyEnd.minute,590);assert.ok(staffLive.snapshot.rows.every(r=>['off','free','vacation','sick'].includes(r.kind)));
 assert.equal(builds,5);assert.equal(writes,4);assert.equal(reportWrites,2);
 denyClaim=true;r=await post();body=await r.json();assert.equal(r.status,200);assert.equal(body.busy,true);assert.equal(releases,3);assert.equal(builds,5);
 // A simultaneous request really contends for the same lease. The successful
 // one skips weather inside the interval and still publishes fresh personnel.
 denyClaim=false;failWeather=false;old={report:saved};const concurrent=await Promise.all([post(),post()]);const bodies=await Promise.all(concurrent.map(x=>x.json()));assert.equal(bodies.filter(x=>x.busy).length,1);assert.equal(bodies.filter(x=>x.skipped&&!x.busy).length,1);assert.equal(builds,6);assert.equal(writes,5);assert.equal(releases,4);
 settings.personnel=normalPersonnel;settings.mode='manual';old={report:{...saved,evaluatedAt:'2026-12-24T09:00:00Z'}};
 items=items.map((x,i)=>({...x,status:i%3===0?'closed':'open'}));
 hourly.wind_gusts_10m=times.map((_,i)=>i%5<3?95:15);
 hourly.snowfall=times.map((_,i)=>i%5<3?7:0);
 hourly.weather_code=times.map((_,i)=>i%5<3?75:71);
 const start=performance.now();r=await post();body=await r.json();assert.equal(r.status,200,JSON.stringify(body));assert.ok(saved.recs.length);assert.equal(builds,8);assert.equal(releases,5);assert.equal(reportWrites,3);
 console.log('Alternating heavy-snow/storm assessment:',Math.round(performance.now()-start),'ms (mock services)');
 console.log('Edge Function: manual/auto, guarded writes, two builds maximum per assessment, error fallback, independent concurrent sources, interval tick, and actual contention verified with mock services');
})().catch(e=>{console.error(e);process.exitCode=1;});
