(function(g){
'use strict';
// Model inputs only: the external snow report remains the snow-depth source.
const elevations=[1760,1950,2150,2345];
const profiles={
 'Kaisersteinbahn I':[1757,2056,8], 'Kaisersteinbahn II':[2056,2345,8], Jägerwaldbahn:[1884,2055,8],
 Wettersteinbahn:[1884,2126,8], Kaiserbodenlift:[1884,2269,8], Muldenlift:[1956,2106,8],
 Steinalmlift:[1955,2133,8], Dorfalmbahn:[1760,1958,8], "Dorfbahn St. Jakob":[1760,2100,8], Übungshang:[1762,1814,8],
 Spitzalmbahn:[1940,2271,8], Steinkopfbahn:[2080,2257,8], Hochkopflift:[2009,2189,8],
 Schartenlift:[2157,2303,8], Weltcup:[1752,1980,8], Kaiserfelsbahn:[1906,2040,8]
};
const key=n=>n==='Übungshanglift'?'Übungshang':n==='Weltcup-Lift'?'Weltcup':n;
const finite=Number.isFinite, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const profile=(name,s={})=>{
 const d=profiles[key(name)];if(!d)return null;
 const x=s.weatherProfiles?.[key(name)]||{};
 const confirmed=['Weltcup','Kaiserfelsbahn'].includes(key(name)),oldHeight=confirmed&&x.stationHeightVersion!==2;
 const min=!oldHeight&&finite(x.min)?clamp(x.min,1700,2500):d[0],max=!oldHeight&&finite(x.max)?clamp(x.max,1700,2500):d[1];
 // Legacy values below the new extreme snowfall threshold were the old
 // closure parameters. A deliberate edit after 3.4d has a version marker.
 const valid=v=>finite(v)&&v>=.5&&v<=20&&(x.snowfallProfileVersion===2||v>=8),limit=valid(x.limit)?x.limit:d[2];
 return {min:Math.min(min,max),max:Math.max(min,max),limit,talLimit:valid(x.talLimit)?x.talLimit:limit,bergLimit:valid(x.bergLimit)?x.bergLimit:limit,configured:!oldHeight&&finite(x.min)&&finite(x.max),confirmed};
};
function band(e,response){
 const h=response?.hourly;if(!Array.isArray(h?.time))return null;
 const val=(k,i)=>finite(h[k]?.[i])?h[k][i]:null;
 return {elevation:e,points:h.time.map((t,i)=>({t,snowfall:val('snowfall',i),temp:val('temperature_2m',i),gust:val('wind_gusts_10m',i),wind:val('wind_speed_10m',i),visibility:val('visibility',i),freezing:val('freezing_level_height',i)}))};
}
const stamp=(day,m)=>day+'T'+String(Math.floor(m/60)).padStart(2,'0')+':00';
const indexes=new WeakMap();
function point(w,e,day,m){
 const target=stamp(day,m),raw=w?.weatherBands;
 if(!Array.isArray(raw)||!raw.length)return null;
 let index=indexes.get(raw);if(!index){index={bands:raw.filter(b=>finite(b.elevation)&&Array.isArray(b.points)).map(b=>({e:b.elevation,byTime:new Map(b.points.map(p=>[p.t,p]))})).sort((a,b)=>a.e-b.e),cache:new Map()};indexes.set(raw,index);}
 const cacheKey=e+'|'+target;if(index.cache.has(cacheKey))return index.cache.get(cacheKey);
 const bands=index.bands.map(b=>({e:b.e,p:b.byTime.get(target)})).filter(b=>b.p);
 if(!bands.length){index.cache.set(cacheKey,null);return null;}
 const a=bands.filter(b=>b.e<=e).at(-1)||bands[0],b=bands.find(b=>b.e>=e)||bands.at(-1);
 const f=a.e===b.e?0:(e-a.e)/(b.e-a.e),out={elevation:e};
 for(const k of ['snowfall','temp','gust','wind','visibility','freezing'])out[k]=finite(a.p[k])&&finite(b.p[k])?a.p[k]+(b.p[k]-a.p[k])*f:null;
 index.cache.set(cacheKey,out);return out;
}
function previous(day,m){if(m>=0)return {day,minute:m};const d=new Date(day+'T12:00Z');d.setUTCDate(d.getUTCDate()-1);return {day:d.toISOString().slice(0,10),minute:m+1440};}
function accumulation(w,e,day,m,hours){
 const values=Array.from({length:hours},(_,i)=>{const t=previous(day,m-i*60);return point(w,e,t.day,t.minute)?.snowfall;});
 return values.every(finite)?values.reduce((a,b)=>a+b,0):null;
}
function stationWeather(name,w,s,day,m){
 const p=profile(name,s);if(!p)return [];
 const sites=[{station:key(name)==='Kaisersteinbahn II'?'Talstation (Mittelstation)':'Talstation',elevation:p.min,limit:p.talLimit},{station:key(name)==='Kaisersteinbahn I'?'Bergstation (Mittelstation)':'Bergstation',elevation:p.max,limit:p.bergLimit}];
 const sample=site=>{
  const model=point(w,site.elevation,day,m),values=[0,60,120].map(i=>{const t=previous(day,m-i);return finite(s.override?.snowfall)&&s.override.snowfall>=0?s.override.snowfall:point(w,site.elevation,t.day,t.minute)?.snowfall;});
  const value=finite(values[0])?values[0]:null,threeHours=values.every(finite)?values.reduce((a,b)=>a+b,0):null;
  const strong=value!==null&&value>=site.limit,accumulated=threeHours!==null&&threeHours>=site.limit*3;
  const recovering=value!==null&&values.slice(1).some(v=>finite(v)&&v>=site.limit)&&!values.slice(0,2).every(v=>finite(v)&&v<site.limit*.75);
  const load=value===null?null:Math.max(value,(threeHours??0)/3),severity=load===null?'unknown':strong||accumulated?'extreme':load>=5?'support':load>=3?'intense':load>=1?'routine':'normal';
  return {...model,...site,value,threeHours,severity,bad:value===null?null:strong||accumulated||recovering,recovering:!strong&&!accumulated&&recovering};
 };
 return sites.map(sample).concat(elevations.filter(e=>e>p.min&&e<p.max).map(e=>sample({station:'Streckenabschnitt',elevation:e,limit:p.talLimit+(p.bergLimit-p.talLimit)*(e-p.min)/(p.max-p.min)})));
}
function intensity(name,w,s,day,m){
 const p=profile(name,s);if(!p)return null;
 const stations=stationWeather(name,w,s,day,m),known=stations.filter(x=>finite(x.value));if(!known.length)return null;
 const peak=known.reduce((a,b)=>b.value>a.value?b:a);
 return {...p,value:peak.value,stations,complete:known.length===stations.length};
}
function restriction(name,w,s,day,m){
 if(s.snowfallRestrictions===false)return null;
 const now=intensity(name,w,s,day,m);if(!now)return null;
 const known=now.stations.filter(x=>finite(x.value)),blocked=known.filter(x=>x.bad);
 // Prefer the most severe threshold exceedance, rather than the absolute largest
 // snowfall (the two stations can have independent thresholds).
 const pick=rows=>rows.reduce((a,b)=>Math.max(b.value/b.limit,(b.threeHours??0)/(3*b.limit))>Math.max(a.value/a.limit,(a.threeHours??0)/(3*a.limit))?b:a);
 const critical=pick(blocked.length?blocked:known);
 return {...now,...critical,bad:blocked.length>0,blockedStations:blocked,complete:now.complete};
}
function assessment(name,w,s,day,m,end){
 const r=restriction(name,w,s,day,m);if(!r?.bad)return r;
 let resume=null;
 for(let t=(Math.floor(m/60)+1)*60;t+60<end;t+=60){const a=restriction(name,w,s,day,t),b=restriction(name,w,s,day,t+60);if(a?.complete&&b?.complete&&!a.bad&&!b.bad){resume=t;break;}}
 return {...r,resume};
}
// Complete every hour, independently of the current time. Real differing
// quarter-hour forecasts are retained; hourly/repeated inputs get a stable
// modelled variation. True calm, missing data and actual input peaks remain distinct.
function quarterSeries(series,step=60,hourly=[]){
 const result=[],groups=new Map(),fallback=new Map();
 for(const x of hourly||[])if(/^\d{4}-\d{2}-\d{2}T\d{2}/.test(x.t||''))fallback.set(x.t.slice(0,13),x);
 for(const x of series||[]){const t=x.t?.slice(0,16),k=t?.slice(0,13);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:(00|15|30|45)$/.test(t||''))continue;if(!groups.has(k))groups.set(k,new Map());groups.get(k).set(t,{...x,t});}
 for(const k of fallback.keys())if(!groups.has(k))groups.set(k,new Map());
 for(const [k,byTime] of groups){
  const rows=[...byTime.values()].sort((a,b)=>a.t.localeCompare(b.t)),base=fallback.get(k)||rows[0];if(!base)continue;
  const repeated=field=>rows.length===4&&rows.every(y=>finite(y[field])&&y[field]===rows[0][field]);
  const missing=field=>rows.length!==4||rows.some(y=>!finite(y[field]));
  const flat=repeated('g'),flatSpeed=repeated('wind');
  let hash=2166136261;for(const c of k)hash=Math.imul(hash^c.charCodeAt(0),16777619);const sign=(hash>>>0)%2?1:-1;
  const fieldValue=(old,field)=>finite(old?.[field])?old[field]:finite(base[field])?base[field]:rows.find(y=>finite(y[field]))?.[field];
  for(let i=0;i<4;i++){
   const t=k+':'+String(i*15).padStart(2,'0'),old=byTime.get(t),shift=sign*[-1,-.35,.35,1][i];
   const gust=fieldValue(old,'g'),speed=fieldValue(old,'wind');
   const vary=(v,amp)=>finite(v)?Math.max(0,Math.round((v+amp*shift)*10)/10):null;
   const g=flat||!finite(old?.g)||step===60&&rows.length===1?vary(gust,Math.min(5,gust*.12)):gust??null;
   const wind=flatSpeed||!finite(old?.wind)||step===60&&rows.length===1?vary(speed,Math.min(3,speed*.1)):speed??null;
   result.push({...base,...old,t,g,wind:finite(wind)&&finite(g)?Math.min(wind,g):wind,direction:fieldValue(old,'direction'),code:fieldValue(old,'code'),simulated:flat||flatSpeed||missing('g')||missing('wind')||!!old?.simulated});
  }
 }
 return result.sort((a,b)=>a.t.localeCompare(b.t));
}
// Repair reports produced by earlier deployments once, for all consumers.
const normalized=new WeakMap();
function normalizeWind(w,day=w?.day||w?.series?.[0]?.t?.slice(0,10)){
 if(!w||!day||(!w.series?.length&&!w.planningSeries?.length&&!w.weatherBands?.length))return w;
 if(w.windModelVersion===3&&w.day===day)return w;
 const cache=normalized.get(w);if(cache?.day===day)return cache;
 const hourly=new Map(),add=x=>{if(x.t?.startsWith(day+'T')){const k=x.t.slice(0,13);hourly.set(k,{...hourly.get(k),...Object.fromEntries(Object.entries(x).filter(([,v])=>v!=null)),t:k+':00'});}};
 for(const x of w.planningSeries||[])add(x);
 for(const x of w.weatherBands?.find(b=>b.elevation===2345)?.points||[])add({t:x.t,g:x.gust,wind:x.wind});
 const series=quarterSeries((w.series||[]).filter(x=>x.t?.startsWith(day+'T')),w.stepMinutes||60,[...hourly.values()]);
 const result={...w,day,series,stepMinutes:15,windModelVersion:3,windSlotVersion:2};normalized.set(w,result);return result;
}
// Older reports contain speed in the hourly mountain weather band, but
// their quarter-hour rows (and sometimes the entire series) omit it.
// Keep all available per-slot speeds, fill gaps from same-hour source data.
// Do not use gusts as a proxy for wind speed or borrow a different day's data.
function windSpeedSeries(w,day){
 const rows=(w?.series||[]).filter(x=>x.t?.startsWith(day+'T')).map(x=>({...x,t:x.t.slice(0,16)}));
 const hourly=new Map();
 for(const x of w?.planningSeries||[])if(x.t?.startsWith(day+'T')&&finite(x.wind))hourly.set(x.t.slice(0,13),{t:x.t.slice(0,13)+':00',wind:x.wind});
 const mountain=w?.weatherBands?.find(b=>b.elevation===2345);
 for(const x of mountain?.points||[])if(x.t?.startsWith(day+'T')&&finite(x.wind))hourly.set(x.t.slice(0,13),{t:x.t.slice(0,13)+':00',wind:x.wind});
 // The stored series itself is a valid fallback for other slots of its hour.
 for(const x of rows)if(finite(x.wind)&&!hourly.has(x.t.slice(0,13)))hourly.set(x.t.slice(0,13),{...x,t:x.t.slice(0,13)+':00'});
 const known=new Map(rows.filter(x=>finite(x.wind)).map(x=>[x.t,x.wind]));
 const derived=quarterSeries(rows,w?.stepMinutes||60,[...hourly.values()]);
 return new Map(derived.map(x=>[x.t,known.get(x.t)??x.wind??null]));
}
// Authoritative slot lookup for server, staffing and chart. Never use a previous
// day's series or manufacture a value for a gap. Explicit corrections affect
// the current operational slot, not the forecast of the remaining day.
function atMinute(w,day,m,s={},override=true){
 if(!w)return w;
 if(w.windSlotVersion===2)w=normalizeWind(w,day);
 const h=Math.floor(m/60),step=w.stepMinutes===15?15:60,t=day+'T'+String(h).padStart(2,'0')+':'+String(Math.floor(m%60/step)*step).padStart(2,'0');
 const i=(w.series||[]).findIndex(x=>x.t===t),x=w.series?.[i];
 const out={...w,day,hour:h,minute:m%60,slotKnown:!!x&&finite(x.g)};
 if(x){Object.assign(out,{gust:x.g,wind:finite(x.wind)?x.wind:windSpeedSeries(w,day).get(t)??null,direction:x.direction??w.direction,code:x.code??w.code,nextGust:w.series[i+1]?.g??null});}
 if(override)for(const k of ['gust','wind','direction','code','visibility'])if(finite(s.override?.[k]))out[k]=s.override[k];
 return out;
}
function localWindField(name,w,s,field){
 if(s.altitudeWind===false||finite(s.override?.[field])||!w?.weatherBands?.length)return w[field];
 const p=profile(name,s);if(!p)return w[field];
 const day=w.day||w.series?.[0]?.t?.slice(0,10)||w.at?.slice(0,10),m=(w.hour??0)*60+(w.minute??0);
 const peak=point(w,2345,day,m)?.[field];
 const samples=[p.min,...elevations.filter(e=>e>p.min&&e<p.max),p.max].map(e=>point(w,e,day,m)?.[field]);
 return finite(peak)&&samples.every(finite)?Math.max(0,Math.max(...samples)+(finite(w[field])?w[field]-peak:0)):w[field];
}
const localGust=(name,w,s)=>localWindField(name,w,s,'gust');
const localSpeed=(name,w,s)=>localWindField(name,w,s,'wind');
const minimumRun=name=>['Kaisersteinbahn I','Kaisersteinbahn II','Jägerwaldbahn','Wettersteinbahn','Dorfalmbahn','Dorfbahn St. Jakob','Spitzalmbahn','Steinkopfbahn'].includes(name)?120:['Weltcup','Kaiserfelsbahn'].includes(name)?60:45;
// Start threshold is stricter than the running threshold. A lack of a full
// minimum-run window is NOT proof that the next 30 minutes are unsafe.
function weatherWindow(name,w,s,from,end,setup=0){
 const min=finite(s.minimumRun?.[name])&&s.minimumRun[name]>=15?s.minimumRun[name]:minimumRun(name);
 const step=w.stepMinutes||60,day=w.day||w.series?.[0]?.t?.slice(0,10);
 const entries=(w.series||[]).filter(x=>x.t?.startsWith(day+'T')).map(x=>({...x,minute:+x.t.slice(11,13)*60+ +x.t.slice(14,16)})).sort((a,b)=>a.minute-b.minute);
 if(!entries.length)return {known:false,viable:null,firstSafe:null,blockedUntil:from};
 let start=null,last=null,firstSafe=null,blockedUntil=from,known=false,viable=null;
 const actualMinute=(w.hour??-1)*60+(w.minute??0);
 for(const x of entries){
  if(x.minute+step<=from||x.minute>=end)continue;
  const isCurrent=actualMinute>=x.minute&&actualMinute<x.minute+step&&from===actualMinute;
  const opts=isCurrent?s:{...s,override:{...s.override,gust:null,wind:null,direction:null,code:null,visibility:null}};
  const local={...w,gust:isCurrent&&finite(w.gust)?w.gust:x.g,direction:isCurrent&&finite(w.direction)?w.direction:x.direction??w.direction,code:isCurrent&&finite(w.code)?w.code:x.code??w.code,hour:Math.floor(x.minute/60),minute:x.minute%60,day};
  const v=g.OperationsRules.wind(key(name),local,opts),snow=restriction(name,local,opts,day,x.minute);
  const complete=finite(local.gust)&&finite(v.gust)&&finite(v.limit)&&finite(local.code)&&snow?.complete!==false;
  const running=complete&&!v.bad&&local.code<95&&!s.extreme&&!snow?.bad;
  const opening=running&&v.gust<v.limit-3;
  const a=Math.max(from,x.minute),b=Math.min(end,x.minute+step);
  if(complete)known=true;
  if(opening&&firstSafe===null)firstSafe=a;
  if(a===blockedUntil&&complete&&!opening)blockedUntil=b;
  if(!running||last!==null&&x.minute-last!==step)start=null;
  if(start===null&&opening)start=a;
  // Throughout loading the stricter threshold must still be met.
  if(start!==null&&a<start+setup&&!opening)start=null;
  if(start!==null&&b-start>=min+setup&&!viable)viable={start,readyAt:start+setup};
  last=x.minute;
 }
 return {known,viable:known?!!viable:null,firstSafe,blockedUntil,...viable};
}
g.OperationsWeather={key,quarterSeries,normalizeWind,windSpeedSeries,atMinute,localGust,localSpeed,minimumRun,weatherWindow,elevations,profiles,profile,band,point,accumulation,stationWeather,intensity,restriction,assessment};
})(globalThis);
