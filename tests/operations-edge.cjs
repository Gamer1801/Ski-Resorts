const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const base=path.join(__dirname,'../supabase/functions/operations');
const raw=fs.readFileSync(path.join(base,'index.ts'),'utf8');
const NativeDate=Date;const now='2026-12-24T10:07:01Z';const day='2026-12-24';
class FixedDate extends NativeDate{constructor(...a){super(...(a.length?a:[now]));}static now(){return NativeDate.parse(now);}}
let handler,items=[],settings,old=null,failWeather=false,logs=[],releases=0,saved=null,staffLive=null;
const result=data=>({data,error:null});
const db={auth:{getUser:async()=>result({user:{id:'test-admin'}})},rpc:async(name,params)=>{
 if(name==='operations_release'){releases++;return result(true);}
 if(name==='operations_apply'){saved=params.p_report;return result(true);}
 assert.equal(name,'operations_claim');return result(true);
},from(name){const rows=()=>({operations_state:{settings},operations_reports:old,resort_items:items,ski_connections:[{id:1,status:'closed'},{id:2,status:'closed'}],technical_fault_details:[],operation_notice_details:[],operations_staff_live:staffLive,admin_users:{user_id:'test-admin'}}[name]);
 const q={select(){return q},eq(){return q},lt(){return q},order(){return q},limit(){return q},single(){return q},maybeSingle(){return q},then(resolve){return Promise.resolve(result(rows())).then(resolve)},upsert(row){if(name==='operations_reports')saved=row.report;if(name==='operations_staff_live')staffLive=row;return Promise.resolve(result(null))}};return q;}};
const times=Array.from({length:72},(_,i)=>'2026-12-'+(24+Math.floor(i/24))+'T'+String(i%24).padStart(2,'0')+':00');
const hourly={time:times};for(const [key,val] of Object.entries({temperature_2m:-5,apparent_temperature:-9,wind_speed_10m:7,snowfall:0,weather_code:1,wind_direction_10m:270,wind_gusts_10m:12,visibility:30000,snow_depth:1}))hourly[key]=times.map(()=>val);
const ctx=vm.createContext({Date:FixedDate,Intl,URLSearchParams,Response,Request,crypto,structuredClone,console:{info(){},warn(...x){logs.push(x.join(' '))}},Deno:{env:{get:k=>k==='OPERATIONS_CRON_SECRET'?'test-secret':undefined},serve(fn){handler=fn}},createClient:()=>db,fetch:async()=>failWeather?new Response('',{status:503}):Response.json({hourly}),resolveSnowReport:async()=>({at:now,status:'fresh',snow:120,valleySnow:70}),resolveSnowCondition:async()=>({condition:'good'}),snowForecast:()=>({})});
for(const [,file] of raw.matchAll(/^import ['"]\.\/(.*?)['"];/gm)) vm.runInContext(fs.readFileSync(path.join(base,file),'utf8'),ctx,{filename:file});
vm.runInContext(stripTypeScriptTypes(raw.replace(/^import .*;\n/gm,'')),ctx,{filename:'index.ts'});
const R=ctx.OperationsRules,P=ctx.OperationsPersonnel,A=ctx.OperationsAttendance,S=ctx.OperationsStaffing;
items=[...Object.keys(R.lifts).map(name=>({name,type:'lift'})),...Object.keys(R.snow).map(name=>({name,type:'piste'})),{name:'Weltcup',type:'lift'},{name:'Kaiserfelsbahn',type:'lift'}].map((x,i)=>({...x,id:String(i+1),status:'closed'}));
const season={name:'Winter',type:'winter',start:'2026-12-01',end:'2027-04-30',periods:[{type:'main',start:'2026-12-01',end:'2027-04-30'}]};
settings={seasons:[season],mode:'manual',override:{snow:100,valleySnow:70},demand:'high',personnel:A.upgrade(P.initialize(season,day),day,'test')};
settings.personnel=S.setPreplan(settings.personnel,day,{'Wettersteinbahn':'closed'},day,settings,true);
const post=()=>handler(new Request('https://example.invalid/functions/v1/operations',{method:'POST',headers:{'x-operations-secret':'test-secret'}}));
(async()=>{
 let r=await post();let body=await r.json();assert.equal(r.status,200,JSON.stringify(body));assert.ok(saved.weather.planningSeries.length);assert.equal(saved.weather.weatherBands.length,4);assert.deepEqual(Array.from(saved.weather.weatherBands,b=>b.elevation),[1760,1950,2150,2345]);assert.equal(staffLive.snapshot.version,8);assert.ok(staffLive.snapshot.stationGroups.length);assert.equal(releases,1);
 old={report:{...saved,evaluatedAt:'2026-12-24T09:00:00Z'}};settings.mode='auto';settings.serverVerified=true;
 r=await post();body=await r.json();assert.equal(r.status,200,JSON.stringify(body));assert.equal(body.automaticWrites,true);assert.equal(releases,2);
 settings.mode='manual';settings.personnel=ctx.OperationsLifecycle.setDutyEnd(settings.personnel,{day,minute:590},true);failWeather=true;r=await post();body=await r.json();assert.equal(r.status,500);assert.equal(body.stage,'Wetterabruf');assert.match(body.error,/HTTP 503/);assert.match(logs.join('\n'),/Wetterabruf.*HTTP 503/);assert.equal(releases,3);assert.equal(staffLive.snapshot.manualDutyEnd.minute,590);assert.ok(staffLive.snapshot.rows.every(r=>['off','free','vacation','sick'].includes(r.kind)));
 console.log('Edge Function: complete manual evaluation, automatic save, and diagnostic 500 response verified with mock services');
})().catch(e=>{console.error(e);process.exitCode=1;});
