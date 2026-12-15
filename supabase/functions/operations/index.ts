import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import './operations-rules.js';
import './operations-planner.js';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const q=async(p:any)=>{const r=await p;if(r.error)throw Error(r.error.message);return r.data};
Deno.serve(async(req)=>{try{
 const secret=Deno.env.get('OPERATIONS_CRON_SECRET');if(!secret||req.headers.get('x-operations-secret')!==secret)return new Response('Unauthorized',{status:401});
 const now=new Date(),day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna'}).format(now),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Vienna',hour:'2-digit',hourCycle:'h23'}).format(now));
 const {settings:s}=await q(db.from('operations_state').select('*').eq('id',1).single());if(s.mode==='off'||hour<6)return Response.json({skipped:true});
 const get=async(e:number)=>{const p=new URLSearchParams({latitude:'47.25',longitude:'13.56',elevation:String(e),hourly:'temperature_2m,weather_code,wind_direction_10m,wind_gusts_10m,visibility,snow_depth',timezone:'Europe/Vienna',forecast_days:'2'});const r=await fetch('https://api.open-meteo.com/v1/forecast?'+p);if(!r.ok)throw Error('Weather unavailable');return (await r.json()).hourly};
 const [b,t]=await Promise.all([get(2345),get(1760)]),i=b.time.indexOf(day+'T'+String(hour).padStart(2,'0')+':00');if(i<0)throw Error('Missing forecast');
 const w={hour,minute:Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Vienna',minute:'2-digit'}).format(now)),series:b.time.map((t:string,j:number)=>({t,g:b.wind_gusts_10m[j],direction:b.wind_direction_10m[j],code:b.weather_code[j]})).filter((x:any)=>x.t.startsWith(day)),temp:b.temperature_2m[i],gust:b.wind_gusts_10m[i],nextGust:b.wind_gusts_10m[i+1],direction:b.wind_direction_10m[i],code:b.weather_code[i],visibility:b.visibility[i],snow:b.snow_depth[i]==null?null:b.snow_depth[i]*100,valleySnow:t.snow_depth[i]==null?null:t.snow_depth[i]*100,...s.override};if([w.gust,w.direction,w.code,w.visibility,w.snow,w.valleySnow].some(x=>!Number.isFinite(x)))throw Error('Incomplete weather');
 const items=await q(db.from('resort_items').select('*')),old=await q(db.from('operations_reports').select('*').eq('day',day).maybeSingle());
 const recs=(globalThis as any).OperationsRules.evaluate(items,w,{...s,weekend:[0,6].includes(new Date(day+'T12:00:00Z').getUTCDay())});
 const report={ack:old?.acknowledged||false,created:old?.report.created||now.toISOString(),weather:w,recs:recs.map((r:any)=>({...r,decision:old?.report.recs?.find((o:any)=>o.id===r.id&&o.to===r.to&&o.reason===r.reason)?.decision||null})),history:old?.report.history||[]};
 const minute=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Vienna',minute:'2-digit'}).format(now));
 const links=await q(db.from('ski_connections').select('*'));for(const x of links){const to=recs.connections[Number(x.id)-1];if(to&&to!==x.status)report.recs.push({id:x.id,table:'ski_connections',name:Number(x.id)===1?'Kaiserstein → St. Jakob':'St. Jakob → Kaiserstein',from:x.status,to,reason:'Skiverbindung',decision:null});}
 const plan=(globalThis as any).OperationsPlanner.plan({now:{hour,minute,weekday:new Date(day+'T12:00:00Z').getUTCDay()},items,recs:report.recs,settings:s,previous:old?.report.plan||{}});
 Object.assign(report,{plan}); const rules=(globalThis as any).OperationsRules; Object.assign(report,{text:rules.text(items,report,s,day)}); Object.assign(report,{morningText:old?.report.morningText||(report as any).text});
 // Automatic writes only in explicitly selected simulation mode.
 if(s.mode==='auto'&&s.serverVerified===true){
 const result=await q(db.rpc('operations_apply',{p_day:day,p_report:report,p_actions:plan.actions,p_notice:rules.notice(items,report.recs)||null}));
 return Response.json({automaticWrites:true,result});
 }
 await q(db.from('operations_reports').upsert({day,report,acknowledged:report.ack,updated_at:now.toISOString()}));return Response.json({recommendations:recs.length,automaticWrites:false});
}catch(e){return Response.json({error:String(e)},{status:500})}});
