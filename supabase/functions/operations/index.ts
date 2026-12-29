import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import './operations-weather.js';
import './operations-rules.js';
import { snowForecast } from './snow-forecast.js';
import { resolveSnowCondition } from './snow-condition.js';
import { resolveSnowReport } from './snow-report.js';
import './operations-seasons.js';
import './operations-demand.js';
import './operations-priority.js';
import './operations-planner.js';
import './operations-evening.js';
import './operations-personnel.js';
import './operations-attendance.js';
import './operations-staffing.js';
import './operations-clearing.js';
import './operations-lifecycle.js';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const q=async(p:any)=>{const r=await p;if(r.error)throw Error(r.error.message);return r.data};
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
const reply=(body:any,init:ResponseInit={})=>Response.json(body,{...init,headers:cors});
const safeError=(e:unknown)=>String(e instanceof Error?e.message:e)
 .replace(/Bearer\s+[^\s]+/gi,'Bearer [redacted]')
 .replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/gi,'$1?[redacted]')
 .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,'[redacted]')
 .replace(/\b(?:sb_secret_|sb_publishable_)[A-Za-z0-9_-]+/g,'[redacted]')
 .slice(0,500);
// Depend on one immutable set of inputs per pass. The cron lease protects
// publication, not the independent upstream reads. A crashed isolate expires.
const G=globalThis as any;
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna'});
const timeFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Vienna',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const timed=async(label:string,fn:()=>Promise<any>)=>{const start=performance.now();try{return await fn();}finally{console.info('[OPERATIONS] Dauer',label,Math.round(performance.now()-start)+' ms');}};
const renew=async(token:string)=>{if(!await q(db.rpc('operations_renew',{p_token:token})))throw Error('Bewertungssperre abgelaufen; nächste Prüfung übernimmt');};
function buildStaff(s:any,now:any,report:any,items:any[],prior:any){
 if(!s?.personnel||s.personnel.structureVersion!==G.OperationsPersonnel.STRUCTURE_VERSION||!items)return null;
 const start=performance.now();
 try{return G.OperationsLifecycle.build(s.personnel,now,items,report,s,prior?.snapshot||null);}
 catch(e){console.warn('[PERSONAL] Snapshot fehlgeschlagen:',safeError(e));return null;}
 finally{console.info('[OPERATIONS] Dauer Personal',Math.round(performance.now()-start)+' ms');}
}
async function publishStaffLive(token:string,now:Date,day:string,snapshot:any){
 if(!snapshot)return null;
 try{await q(db.rpc('operations_write_staff',{p_token:token,p_day:day,p_snapshot:snapshot,p_updated_at:now.toISOString()}));return snapshot;}
 catch(e){console.warn('[PERSONAL] Snapshot-Speicherung fehlgeschlagen:',safeError(e));return null;}
}
async function snowSources(previous:any,day:string,now:Date){
 const sources=[{url:Deno.env.get('SNOW_REPORT_URL')||'https://www.obertauern.com/marker-api.json',token:Deno.env.get('SNOW_REPORT_TOKEN')},{url:Deno.env.get('SNOW_REPORT_FALLBACK_URL'),token:Deno.env.get('SNOW_REPORT_FALLBACK_TOKEN')}];
 let prior=previous?.snowCandidate;
 if(!prior?.at){const earlier=await q(db.from('operations_reports').select('report').lt('day',day).order('day',{ascending:false}).limit(7));prior=earlier?.map((x:any)=>x.report?.weather?.snowCandidate).find((x:any)=>x?.at)||null;}
 console.info('[SCHNEE] Abruf gestartet; URL-Override',!!Deno.env.get('SNOW_REPORT_URL'));
 const [snowCandidate,condition]=await Promise.all([resolveSnowReport({sources,previous:prior,now:now.getTime()}),resolveSnowCondition(prior,now.getTime())]);
 Object.assign(snowCandidate,condition);
 console.info('[SCHNEE] Ergebnis',snowCandidate.status,snowCandidate.snow,snowCandidate.valleySnow,!!condition.condition);
 return snowCandidate;
}
async function avalancheSource(previous:any,day:string,now:Date){
 // Optional source supplied by the administrator; an unavailable bulletin
 // must never be shown as official level zero or used to clear local closures.
 const region=Deno.env.get('AVALANCHE_REGION_ID'),url=(region&&Deno.env.get('AVALANCHE_REPORT_URL'))||`https://static.lawinen-warnung.eu/bulletins/${day}/${day}_AT-05_de_CAAMLv6.json`;
 let avalancheReport:any={status:'unavailable'};
 const cached=previous?.avalancheReport;
 const cacheMatches=cached?.source===url&&cached?.selection===(region||'AT-05');
 if(cacheMatches&&now.getTime()-Date.parse(cached.checkedAt)<15*60000&&(!cached.validity||Date.parse(cached.validity.endTime)>now.getTime()))avalancheReport=cached;
 else {try{
  const res=await fetch(url,{signal:AbortSignal.timeout(6000)});if(!res.ok)throw Error('HTTP '+res.status);
  const json=await res.json(),bulletins=Array.isArray(json.bulletins)?json.bulletins:[];
  const entries=bulletins.filter((b:any)=>(!region||b.regions?.some((r:any)=>r.regionID===region))&&Date.parse(b.validity?.startTime)<=now.getTime()&&Date.parse(b.validity?.endTime)>now.getTime());
  const levels:any={low:1,moderate:2,considerable:3,high:4,very_high:5,veryHigh:5};
  const danger=entries.flatMap((b:any)=>(b.dangerRatings||[]).map((r:any)=>({level:levels[r.mainValue]??null,elevation:r.elevation||null,aspects:r.aspects||null,regions:b.regions||[]}))).filter((r:any)=>r.level);
  if(danger.length){avalancheReport={status:'current',region:region||'Salzburg (höchste gemeldete Referenzstufe)',level:Math.max(...danger.map((d:any)=>d.level)),danger,validity:{endTime:new Date(Math.min(...entries.map((b:any)=>Date.parse(b.validity.endTime)))).toISOString()}};}
 }catch(e){console.warn('[LAWINEN] Referenzbericht nicht verfügbar');}
 avalancheReport={...avalancheReport,source:url,selection:region||'AT-05',checkedAt:now.toISOString()};}
 return avalancheReport;
}
Deno.serve(async(req)=>{if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method!=='POST')return reply({error:'Method not allowed'},{status:405});let lease:string|null=null;let stage='Authentifizierung';let fallbackStaff:(()=>Promise<any>)|null=null;try{
 const secret=Deno.env.get('OPERATIONS_CRON_SECRET');
 const cron=!!secret&&req.headers.get('x-operations-secret')===secret;
 if(!cron){const token=req.headers.get('Authorization')?.replace(/^Bearer /i,'');if(!token)return reply({error:'Unauthorized'},{status:401});const {data,error}=await db.auth.getUser(token);if(error||!data.user)return reply({error:'Unauthorized'},{status:401});const admin=await q(db.from('admin_users').select('*').eq('user_id',data.user.id).maybeSingle());if(!admin)return reply({error:'Forbidden'},{status:403});}
 const weatherOnly=!cron&&(await req.json().catch(()=>({})))?.weatherOnly===true;
 stage='Bewertungssperre';
 const candidate=crypto.randomUUID();if(!await q(db.rpc('operations_claim',{p_token:candidate})))return reply({busy:true,skipped:true,message:'Bewertung läuft bereits'});lease=candidate;
 const now=new Date(),day=dayFormat.format(now),parts=timeFormat.formatToParts(now),hour=Number(parts.find(p=>p.type==='hour')?.value),minute=Number(parts.find(p=>p.type==='minute')?.value),clock={day,minute:hour*60+minute},weekday=new Date(day+'T12:00:00Z').getUTCDay();
 console.info('[SCHNEE] Aufruf',cron?'cron':'admin',hour);
 stage='Betriebsdaten';
 const [{settings:s},old,items,priorStaff]=await timed('Betriebsdaten',()=>Promise.all([
  q(db.from('operations_state').select('*').eq('id',1).single()),
  q(db.from('operations_reports').select('*').eq('day',day).maybeSingle()),
  q(db.from('resort_items').select('*')),
  q(db.from('operations_staff_live').select('snapshot,updated_at').eq('day',day).maybeSingle()).catch(e=>{console.warn('[PERSONAL] Letzter Serverstand nicht abrufbar:',safeError(e));return null;})
 ]));
 const staffOnly=async()=>{const snapshot=buildStaff(s,clock,old?.report,items,priorStaff);if(snapshot)await publishStaffLive(candidate,now,day,snapshot);};
 fallbackStaff=staffOnly;
 if((cron&&s.mode==='off')||(hour<6||hour*60>=G.OperationsEvening.cutoff(s)+60)){await staffOnly();console.info('[SCHNEE] Übersprungen: Modus oder Nachtpause');return reply({skipped:true});}
 if(Array.isArray(s.seasons)&&s.seasons.length){const season=G.OperationsSeasons.resolve(s.seasons,day);if(season.type!=='winter'){await staffOnly();return reply({skipped:true,season:season.type});}s.main=season.main;}
 Object.assign(s,G.OperationsDemand.resolve(s,day));
 const rules=(globalThis as any).OperationsRules;
 const previous=old?.report?.weather;
 const critical=!!previous&&(previous.code>=95||previous.gust>=120||Object.keys(rules.lifts).some(k=>{const v=rules.wind(k,previous,s);return v.gust>=v.limit-5||(globalThis as any).OperationsWeather.restriction(k,previous,s,day,clock.minute)?.bad;}));
 const normal=[2,5,10,15].includes(Number(s.checkInterval))?Number(s.checkInterval):5;
 const fast=[1,2].includes(Number(s.stormInterval))?Number(s.stormInterval):2;
 const interval=critical&&s.stormChecks!==false?Math.min(normal,fast):normal;
 const last=Date.parse(old?.report?.evaluatedAt||'');
 if(cron&&Number.isFinite(last)&&Math.floor(now.getTime()/60000)-Math.floor(last/60000)<interval){await staffOnly();console.info('[SCHNEE] Übersprungen: Intervall');return reply({skipped:true,interval});}
 stage='Wetterabruf';
 const get=async(e:number)=>{const p=new URLSearchParams({latitude:'47.25',longitude:'13.56',elevation:String(e),hourly:'temperature_2m,apparent_temperature,wind_speed_10m,snowfall,weather_code,wind_direction_10m,wind_gusts_10m,visibility,snow_depth,freezing_level_height',minutely_15:'temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility',timezone:'Europe/Vienna',forecast_days:'5',past_days:'1'});const r=await fetch('https://api.open-meteo.com/v1/forecast?'+p,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Wetterdienst nicht verfügbar (HTTP '+r.status+')');return await r.json()};
 // Independent network and database queries start together. Keep errors attached
 // to each result so a rejected request never becomes an unhandled promise.
 const settle=(p:Promise<any>)=>p.then(value=>({value,error:null}),error=>({value:null,error}));
 const [forecastResult,snowResult,avalancheResult,detailsResult]=await Promise.all([
  settle(timed('Wetterabruf',()=>Promise.all([get(2345),get(1760),...[1950,2150].map(e=>get(e).catch(()=>null))]))),
  settle(timed('Schneebericht',()=>snowSources(previous,day,now))),
  settle(timed('Lawinenbericht',()=>avalancheSource(previous,day,now))),
  settle(timed('Statusdetails',()=>Promise.all([q(db.from('ski_connections').select('*')),q(db.from('technical_fault_details').select('item_id,reason,started_at')),q(db.from('operation_notice_details').select('item_id,reason'))])))
 ]);
 if(forecastResult.error)throw forecastResult.error;
 const [br,tr,...intermediate]=forecastResult.value,b=br.hourly,t=tr.hourly,i=b.time.indexOf(day+'T'+String(hour).padStart(2,'0')+':00');if(i<0)throw Error('Missing forecast');
 const w={at:now.toISOString(),day,hour,minute,series:b.time.map((t:string,j:number)=>({t,g:b.wind_gusts_10m[j],wind:b.wind_speed_10m[j],direction:b.wind_direction_10m[j],code:b.weather_code[j]})).filter((x:any)=>x.t.startsWith(day)),temp:b.temperature_2m[i],gust:b.wind_gusts_10m[i],nextGust:b.wind_gusts_10m[i+1],direction:b.wind_direction_10m[i],code:b.weather_code[i],visibility:b.visibility[i],snow:b.snow_depth[i]==null?null:b.snow_depth[i]*100,valleySnow:t.snow_depth[i]==null?null:t.snow_depth[i]*100,...s.override};if([w.gust,w.direction,w.code,w.visibility].some(x=>!Number.isFinite(x)))throw Error('Incomplete weather');
 const hourlyWind=w.series;
 const m=br.minutely_15, quarter=Math.floor(w.minute/15)*15, stamp=day+'T'+String(hour).padStart(2,'0')+':'+String(quarter).padStart(2,'0');
 const j=m?.time?.indexOf(stamp)??-1;
 // The existence of the CURRENT quarter must never decide whether future
 // quarter-hour data is loaded. Merge the entire day with hourly fallback.
 if(j>=0&&['temperature_2m','weather_code','wind_direction_10m','wind_gusts_10m','visibility'].every(k=>Number.isFinite(m[k]?.[j])))Object.assign(w,{temp:m.temperature_2m[j],direction:m.wind_direction_10m[j],code:m.weather_code[j],visibility:m.visibility[j],...s.override});
 const quarters=Array.isArray(m?.time)?m.time.map((t:string,k:number)=>({t,g:m.wind_gusts_10m?.[k],wind:m.wind_speed_10m?.[k],direction:m.wind_direction_10m?.[k],code:m.weather_code?.[k]})).filter((x:any)=>x.t.startsWith(day)):[];
 {const series=G.OperationsWeather.quarterSeries(quarters,15,hourlyWind);const current=series.find((x:any)=>x.t===stamp);Object.assign(w,{series,stepMinutes:15,windModelVersion:3,windQuarterSource:'Modellierte Windprognose',...(current&&Number.isFinite(current.g)?{gust:current.g,nextGust:series[series.indexOf(current)+1]?.g}: {})});}
 const read=(h:any)=>({temp:h.temperature_2m[i],feels:h.apparent_temperature[i],wind:h.wind_speed_10m[i],gust:h.wind_gusts_10m[i],direction:h.wind_direction_10m[i],code:h.weather_code[i],visibility:h.visibility[i],snow:h.snow_depth[i]==null?null:h.snow_depth[i]*100,fresh:h.snowfall.slice(Math.max(0,i-23),i+1).reduce((a:number,v:number)=>a+(v||0),0)});
 Object.assign(w,{planningSeries:b.time.map((t:string,k:number)=>({t,g:b.wind_gusts_10m[k],wind:b.wind_speed_10m[k],direction:b.wind_direction_10m[k],code:b.weather_code[k]})).filter((x:any)=>x.t.slice(0,10)>=day),feels:b.apparent_temperature[i],wind:w.series.find((x:any)=>x.t===stamp)?.wind??b.wind_speed_10m[i],fresh:read(b).fresh,tal:read(t),forecast:b.time.map((t:string,k:number)=>({t,g:b.wind_gusts_10m[k],temp:b.temperature_2m[k],code:b.weather_code[k]})).filter((x:any)=>x.t.endsWith('T12:00')&&x.t>=day)});
 stage='Schneebericht';
 if(snowResult.error)throw snowResult.error;
 const snowCandidate=snowResult.value;
 if(avalancheResult.error)console.warn('[LAWINEN] Abruf fehlgeschlagen:',safeError(avalancheResult.error));
 Object.assign(w,{avalancheReport:avalancheResult.value||{status:'unavailable'}});
 Object.assign(w,{weatherBands:[[1760,tr],[1950,intermediate[0]],[2150,intermediate[1]],[2345,br]].map(([e,r])=>(globalThis as any).OperationsWeather.band(e,r)).filter(Boolean),snowCandidate,snowForecast:snowForecast(b.snowfall,i)});
 Object.assign(w,(globalThis as any).OperationsWeather.atMinute(w,day,hour*60+minute,s),{windSlotVersion:2});
 Object.assign(w,rules.snowWeather(w,s,now.getTime()));

 stage='Statusdetails';
 if(detailsResult.error)throw detailsResult.error;
 const [links,technicalFaults,noticeDetails]=detailsResult.value;
 await renew(candidate);
 stage='Betriebsempfehlungen';
 const ignoredLocks={...s.locks};
 const currentStaff=buildStaff(s,clock,{...old?.report,weather:w,evaluatedAt:now.toISOString()},items,priorStaff);
 if(currentStaff)fallbackStaff=()=>publishStaffLive(candidate,now,day,currentStaff);
 const operationalSettings={...s,_liveSnapshot:currentStaff};
 const ruleSettings={...operationalSettings,weekend:[0,6].includes(weekday)};
 const initial=rules.dayRecommendations(items,w,ruleSettings);
 let changedLocks=false;
 for(const r of initial)if(!ignoredLocks[r.id]&&old?.report?.recs?.some((o:any)=>o.id===r.id&&o.from===r.from&&o.to===r.to&&o.reason===r.reason&&o.decision==='Ignoriert')){ignoredLocks[r.id]=true;changedLocks=true;}
 const recs=changedLocks?rules.dayRecommendations(items,w,{...ruleSettings,locks:ignoredLocks}):initial;
 if(changedLocks)for(const r of initial)if(ignoredLocks[r.id]&&!s.locks?.[r.id])recs.push(r);
 console.info('[OPERATIONS] Empfehlungen berechnet',recs.length);
 
 stage='Tagesplanung';
 const report={publishedNotice:old?.report?.publishedNotice??null,ack:old?.report.ack||old?.acknowledged||false,created:old?.report.created||now.toISOString(),weather:w,recs:recs.map((r:any)=>({...r,decision:old?.report.recs?.find((o:any)=>o.id===r.id&&o.table===r.table&&o.from===r.from&&o.to===r.to&&o.reason===r.reason&&o.decision==='Ignoriert')?.decision||null})),history:old?.report.history||[]};
 for(const x of links){const to=recs.connections[Number(x.id)-1];if(rules.dayRecommendationsAllowed(s,w)&&to&&to!==x.status)report.recs.push({id:x.id,table:'ski_connections',name:Number(x.id)===1?'Kaiserstein → St. Jakob':'St. Jakob → Kaiserstein',from:x.status,to,reason:rules.dayOutside(s,{day,hour,minute})?'Abweichende Tagesbetriebszeit':'Skiverbindung',description:rules.connectionDescription(x.id,to,recs.connectionDetails),decision:null});}
 const plan=(globalThis as any).OperationsPlanner.plan({now:{day,hour,minute,weekday},items,recs:report.recs,settings:operationalSettings,weather:w,previous:old?.report.plan||{}});
 stage='Tagesbericht und Statusmeldungen';
 const observedAt=now.toISOString();
 const observations={...(old?.report.observations||{})};
 for(const x of items){const h=rules.effectiveHours(x,{...w,day},s),inHours=hour*60+minute>=h.start&&hour*60+minute<h.end;const status=inHours?x.status:'outside';const previous=observations[x.id]||[];if(previous.at(-1)?.status!==status)observations[x.id]=[...previous,{status,at:observedAt,name:x.name}];}
 for(const x of links){const key='connection:'+x.id;const status=hour*60+minute>=510&&hour*60+minute<990&&!rules.dayOutside(s,{day,hour,minute})?x.status:'outside';const previous=observations[key]||[];if(previous.at(-1)?.status!==status)observations[key]=[...previous,{status,at:observedAt,name:Number(x.id)===1?'Kaiserstein → St. Jakob':'St. Jakob → Kaiserstein'}];}
 Object.assign(report,{weatherSamples:[...(old?.report.weatherSamples||[]),{at:observedAt,gust:w.gust,temp:w.temp,snow:w.snow,valleySnow:w.valleySnow,snowReport:w.snowReport,snowOverride:{snow:Number.isFinite(s.override?.snow),valleySnow:Number.isFinite(s.override?.valleySnow)}}],observations,plan,evaluatedAt:now.toISOString(),schedule:hour<21?(globalThis as any).OperationsRules.schedule(items,w,operationalSettings,report.recs):old?.report.schedule||[]}); Object.assign(report,{technicalFaults}); Object.assign(report,{operationNotices:rules.mergeNoticeSnapshots(old?.report.operationNotices,rules.noticeSnapshot(items,noticeDetails,{...w,day}))}); Object.assign(report,{text:rules.text(items,report,s,day)}); Object.assign(report,{morningText:old?.report.morningText||(report as any).text});
 Object.assign(report,{weatherWindows:hour<21?rules.weatherWindows(items,w,{...operationalSettings,locks:ignoredLocks,weekend:[0,6].includes(new Date(day+'T12:00:00Z').getUTCDay())}):[]});
 stage='Bericht speichern';
 // Auto mode must publish the checked staffing snapshot before the SQL opening
 // guard runs. Manual reports need only the final snapshot. New recommendations
 // can create patrol tasks, so retain that dependent second calculation.
 await renew(candidate);
 const auto=!weatherOnly&&s.mode==='auto'&&s.serverVerified===true&&(!s.personnel||currentStaff);
 const before=auto&&currentStaff?await publishStaffLive(candidate,now,day,currentStaff):null;
 if(auto&&(!s.personnel||before)){
  const result=await q(db.rpc('operations_write_report',{p_token:candidate,p_day:day,p_report:report,p_updated_at:now.toISOString(),p_actions:plan.actions,p_notice:[hour>=17?null:rules.notice(items,hour*60+minute<510?report.recs:plan.actions,w,s),plan.dayHoursNotice,plan.eveningNotice,rules.publicNoticeLines(items,{...w,day})].filter(Boolean).join("\n\n")||null}));
  fallbackStaff=null;
  // Actual status/notice writes may have changed the station or patrol plan.
  try{
   const [finalItems,committed]=await Promise.all([plan.actions.length||plan.nightActions?.length?q(db.from('resort_items').select('*')):items,q(db.from('operations_reports').select('report').eq('day',day).maybeSingle())]);
   const committedReport=committed?.report?.evaluatedAt===report.evaluatedAt?committed.report:report;
   const finalStaff=buildStaff(s,clock,committedReport,finalItems,{snapshot:before});
   await publishStaffLive(candidate,now,day,finalStaff);
  }catch(e){console.warn('[PERSONAL] Nachlauf wird bei der nächsten Prüfung wiederholt:',safeError(e));}
  console.info('[SCHNEE] RPC Speicherung abgeschlossen');return reply({automaticWrites:true,result});
 }
 await q(db.rpc('operations_write_report',{p_token:candidate,p_day:day,p_report:report,p_updated_at:now.toISOString(),p_actions:null,p_notice:null}));
 fallbackStaff=null;
 const finalStaff=buildStaff(s,clock,report,items,priorStaff);
 await publishStaffLive(candidate,now,day,finalStaff||currentStaff);
 console.info('[SCHNEE] Bericht gespeichert');return reply({recommendations:recs.length,automaticWrites:false});
}catch(e){if(fallbackStaff){try{await fallbackStaff();}catch(staffError){console.warn('[PERSONAL] Ersatzlauf fehlgeschlagen:',safeError(staffError));}}const message=safeError(e);console.warn('[OPERATIONS] Fehler:',stage,message);return reply({error:message,stage},{status:500})}finally{if(lease){try{await q(db.rpc('operations_release',{p_token:lease}));}catch(e){console.warn('[OPERATIONS] Bewertungssperre konnte nicht freigegeben werden',safeError(e));}}}});
