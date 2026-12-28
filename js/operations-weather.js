(function(g){
'use strict';
// Model inputs only: the external snow report remains the snow-depth source.
const elevations=[1760,1950,2150,2345];
const profiles={
 'Kaisersteinbahn I':[1757,2056,8], 'Kaisersteinbahn II':[2056,2345,8], Jägerwaldbahn:[1884,2055,8],
 Wettersteinbahn:[1884,2126,8], Kaiserbodenlift:[1884,2269,8], Muldenlift:[1956,2106,8],
 Steinalmlift:[1955,2133,8], Dorfalmbahn:[1760,1958,8], Übungshang:[1762,1814,8],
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
// Deterministic sub-hour variation only for hourly/repeated gusts; preserve
// genuine differing 15-minute model inputs and explicit manual overrides.
function quarterSeries(series,step=60){
 const result=[],hash=t=>{let h=2166136261;for(const c of t)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)%1000/999;};
 const groups=new Map();for(const x of series||[]){const k=x.t?.slice(0,13);if(k)groups.set(k,[...(groups.get(k)||[]),x]);}
 for(const [k,rows] of groups){
  rows.sort((a,b)=>a.t.localeCompare(b.t));
  const x=rows[0];if(!finite(x.g)){result.push(...rows);continue;}
  const flat=step!==15||rows.length===4&&rows.every(y=>y.g===x.g);
  const flatSpeed=step!==15||rows.length===4&&rows.every(y=>y.wind===x.wind);
  if(!flat&&!flatSpeed||rows.every(y=>y.simulated)){result.push(...rows);continue;}
  const amp=Math.min(5,x.g*.12),sign=hash(k)<.5?-1:1;
  for(let i=0;i<4;i++){
   const t=k+':'+String(i*15).padStart(2,'0'),old=rows.find(y=>y.t===t);
   if(step===15&&!old)continue;
   const shift=sign*[-1,-.35,.35,1][i],g=flat?Math.max(0,Math.round((x.g+amp*shift)*10)/10):old.g;
   const wind=flatSpeed&&finite(x.wind)?Math.max(0,Math.min(g,Math.round((x.wind+Math.min(3,x.wind*.1)*shift)*10)/10)):old?.wind??x.wind;
   result.push({...old||x,t,g,wind,simulated:flat||flatSpeed&&finite(x.wind)||!!old?.simulated});
  }
 }
 return result.sort((a,b)=>a.t.localeCompare(b.t));
}
// Authoritative slot lookup for server, staffing and chart. Never use a previous
// day's series or manufacture a value for a gap. Explicit corrections affect
// the current operational slot, not the forecast of the remaining day.
function atMinute(w,day,m,s={},override=true){
 if(!w)return w;
 const h=Math.floor(m/60),step=w.stepMinutes===15?15:60,t=day+'T'+String(h).padStart(2,'0')+':'+String(Math.floor(m%60/step)*step).padStart(2,'0');
 const i=(w.series||[]).findIndex(x=>x.t===t),x=w.series?.[i];
 const out={...w,day,hour:h,minute:m%60,slotKnown:!!x&&finite(x.g)};
 if(x){Object.assign(out,{gust:x.g,wind:x.wind??w.wind,direction:x.direction??w.direction,code:x.code??w.code,nextGust:w.series[i+1]?.g??null});}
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
const minimumRun=name=>['Kaisersteinbahn I','Kaisersteinbahn II','Jägerwaldbahn','Wettersteinbahn','Dorfalmbahn','Spitzalmbahn','Steinkopfbahn'].includes(name)?120:['Weltcup','Kaiserfelsbahn'].includes(name)?60:45;
function weatherWindow(name,w,s,from,end,setup=0){
 const min=finite(s.minimumRun?.[name])&&s.minimumRun[name]>=15?s.minimumRun[name]:minimumRun(name);
 const step=w.stepMinutes||60,day=w.day||w.series?.[0]?.t?.slice(0,10);
 const entries=(w.series||[]).filter(x=>x.t?.startsWith(day+'T')).map(x=>({...x,minute:+x.t.slice(11,13)*60+ +x.t.slice(14,16)}));
 if(!entries.length)return {known:false,viable:null};
 let start=null,last=null;
 for(const x of entries){
  if(x.minute+step<=from||x.minute>=end)continue;
  const local={...w,gust:x.g,direction:x.direction??w.direction,code:x.code??w.code,hour:Math.floor(x.minute/60),minute:x.minute%60,day};
  const v=g.OperationsRules.wind(key(name),local,s),snow=restriction(name,local,s,day,x.minute);
  const good=finite(v.gust)&&v.gust<v.limit-3&&(local.code??0)<95&&!s.extreme&&!snow?.bad&&snow?.complete!==false;
  if(!good||last!==null&&x.minute-last!==step)start=null;
  if(good){start??=Math.max(from,x.minute);if(Math.min(end,x.minute+step)-start>=min+setup)return {known:true,viable:true,start,readyAt:start+setup};}
  last=x.minute;
 }
 return {known:true,viable:false};
}
g.OperationsWeather={key,quarterSeries,atMinute,localGust,localSpeed,minimumRun,weatherWindow,elevations,profiles,profile,band,point,accumulation,stationWeather,intensity,restriction,assessment};
})(globalThis);
