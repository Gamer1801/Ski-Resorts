(function(g){
const groups={kaiserstein:{lift:'Kaisersteinbahn I',pistes:['3','3a'],days:[3,6],start:'17:00',end:'20:00'},jaegerwald:{lift:'Jägerwaldbahn',pistes:['1'],days:[3,6],start:'17:00',end:'20:00'},rodel:{offer:'Rodelbahn Kaiserstein',days:[0,1,2,3,4,5,6],start:'17:00',end:'21:00'}};
const minute=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)?Number(t.slice(0,2))*60+Number(t.slice(3)):NaN;
const norm=v=>String(v||'').toLowerCase().replace(/^\s*[23468]er[ -]+/,'').replace(/[^\p{L}\p{N}]/gu,'');
const key=x=>x.type==='piste'?g.OperationsRules.pisteKey(x):norm(x.name);
// Calendar only: usable for future staff planning without inventing weather or public opening status.
function calendar(id,day,settings={},dayOfWeek=null){
 const d=groups[id];if(!d)return null;
 const c=settings.evening?.[id]||{},start=c.start??d.start,end=c.end??d.end,a=minute(start),b=minute(end);
 const dateOverride=typeof c.dates?.[day]==='boolean'?c.dates[day]:null;
 const weekday=dayOfWeek??new Date(day+'T12:00:00Z').getUTCDay(),scheduled=(c.days??d.days).includes(weekday);
 return {id,start,end,a,b,dateOverride,planned:dateOverride??(c.mode==='off'?false:c.mode==='on'?true:scheduled),valid:Number.isFinite(a)&&Number.isFinite(b)&&a<b};
}
function evaluate({now,items,settings={},weather}){
 const rules=g.OperationsRules, by=new Map(), result=[];
 for(const x of items){const k=key(x);if(k==null)continue;if(!by.has(k))by.set(k,x);else by.set(k,null);}
 const match=k=>by.get(norm(k));
 for(const [id,d] of Object.entries(groups)){
 const c=settings.evening?.[id]||{}, {start,end,a,b,dateOverride,planned,valid}=calendar(id,now.day,settings,now.weekday),t=now.hour*60+now.minute;
 const cancellationReason=dateOverride===false?(c.dateReasons?.[now.day]==='witterungsbedingt'?'witterungsbedingt':'betrieblich'):null;
 const context={...weather,...now};
 function check(k){const x=match(k);if(!x||x.technical_fault||settings.locks?.[x.id]||rules.noticeConstraint(x,context))return 'betrieblich';
 if(!weather||weather.snowBlocked||!Number.isFinite(weather.gust)||!Number.isFinite(weather.code)||settings.extreme||weather.gust>=120||weather.code>=95)return 'witterungsbedingt';
 if(x.type==='lift'){if(g.OperationsWeather?.restriction(k,weather,settings,now.day,now.hour*60+now.minute)?.bad)return 'witterungsbedingt';const w=rules.wind(k,weather,settings);if(!Number.isFinite(w.gust)||w.bad)return 'witterungsbedingt';}
 const min=d.offer?25:rules.snow[k];if(min!=null){const depth=d.offer?weather.valleySnow:settings.snow?.[k]??(k==='3a'?weather.valleySnow:weather.snow);if(!Number.isFinite(depth)||depth<(settings.minimums?.[k]??min))return 'witterungsbedingt';}return null;}
 const pistes=(d.pistes||[]).filter(k=>c.pistes?.[k]!==false);const members=[...(d.lift?[d.lift]:[]),...pistes,...(d.offer?[d.offer]:[])];
 const checks=members.map(k=>({key:k,id:match(k)?.id,reason:check(k)}));
 if(d.lift){const lift=checks[0];for(const p of checks.slice(1))if(lift.reason)p.reason=lift.reason;const p3=checks.find(x=>x.key==='3');if(p3&&!checks.some(x=>x.key==='3a'&&!x.reason))p3.reason=p3.reason||'betrieblich';if(!checks.slice(1).some(x=>!x.reason))lift.reason=lift.reason||checks.slice(1).find(x=>x.reason)?.reason||'betrieblich';}
 const eligible=planned&&valid&&checks.some(x=>!x.reason);const state=!planned?'not_planned':!valid?'invalid':t>=b?'ended':!eligible?'blocked':t<a?'planned':'eligible';
 result.push({id,start,end,planned,eligible,state,dateOverride,cancellationReason,members:checks.map(x=>({...x,eligible:eligible&&!x.reason,active:eligible&&!x.reason&&t>=a&&t<b}))});
 }return result;
}
function cutoff(settings={}){return Math.max(1260,...Object.entries(groups).map(([id,d])=>{const n=minute(settings.evening?.[id]?.end??d.end);return Number.isFinite(n)?n:1260;}));}
function markers(items,evening){const wanted=new Map();for(const group of evening)for(const m of group.members)if(m.id!=null&&m.eligible&&group.state!=='ended')wanted.set(m.id,group);return items.filter(x=>wanted.has(x.id)||x.night_enabled).map(x=>{const group=wanted.get(x.id),enabled=!!group;return {id:x.id,enabled,from:!!x.night_enabled,start:group?.start||String(x.night_start||'17:00').slice(0,5),end:group?.end||String(x.night_end||'21:00').slice(0,5)};}).filter(a=>{const x=items.find(x=>x.id===a.id);return a.enabled!==a.from||(a.enabled&&(a.start!==String(x.night_start||'').slice(0,5)||a.end!==String(x.night_end||'').slice(0,5)));});}
function notice(evening,previous=[]){
 const names={kaiserstein:'der Nachtskilauf an der Kaisersteinbahn I',jaegerwald:'der Nachtskilauf an der Jägerwaldbahn',rodel:'das Nachtrodeln auf der Rodelbahn Kaiserstein'};
 const parts=[];const available=x=>x?.eligible&&x.state!=='ended';
 for(const x of evening){const old=previous.find(y=>y.id===x.id);if(x.state==='ended')continue;
 const cancelled=x.state==='blocked'||x.state==='invalid'||(!x.planned&&x.cancelled);
 if(cancelled){const weather=x.cancellationReason==='witterungsbedingt'||(x.planned&&x.members.some(m=>m.reason==='witterungsbedingt'));parts.push(names[x.id].replace(/^./,c=>c.toUpperCase())+' muss heute leider '+(weather?'witterungsbedingt':'aus betrieblichen Gründen')+' entfallen.');}
 else if(available(x)){for(const m of x.members.filter(m=>m.reason&&m.key==='3'))parts.push('Piste 3 steht beim heutigen Nachtskilauf '+(m.reason==='witterungsbedingt'?'witterungsbedingt':'aus betrieblichen Gründen')+' nicht zur Verfügung.');}
 }
 if(available(evening.find(x=>x.id==='jaegerwald'))&&!available(evening.find(x=>x.id==='kaiserstein')))parts.push('Der heutige Nachtskilauf findet an der Jägerwaldbahn auf Piste 1 statt. Unser Skibus bringt euch bequem zum Nachtskilauf.');
 return parts.join(' ');
}
g.OperationsEvening={calendar,evaluate,cutoff,markers,notice};
})(typeof window==='undefined'?globalThis:window);
