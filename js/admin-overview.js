(function(g){
 'use strict';
 const collator=new Intl.Collator('de',{numeric:true,sensitivity:'base'});
 function pisteNumber(x){
  const n=String(x?.name||'').match(/^\s*(?:piste\s*)?(\d+)\s*([a-z])?(?=\s|[.:-]|$)/i);
  if(n)return [+n[1],(n[2]||'').toLowerCase()];
  const k=String(x?.map_key||'').match(/(?:^|:)piste:(\d+)([a-z]?)$/i);
  return k?[+k[1],k[2].toLowerCase()]:null;
 }
 function comparePistes(a,b){
  const x=pisteNumber(a),y=pisteNumber(b);
  if(x&&y)return x[0]-y[0]||collator.compare(x[1],y[1])||collator.compare(a.name,b.name);
  if(x||y)return x?-1:1;
  return collator.compare(a.name,b.name);
 }
 // The daily target is independent of the current time. A finished lift
 // remains part of today's count, not part of the current running count.
 function plannedLifts(items,report,settings,snapshot,now,rules){
  const lifts=items.filter(x=>x.type==='lift'),pre=settings.personnel&&g.OperationsStaffing?g.OperationsStaffing.plannedUnits(settings.personnel,now.day,settings):settings.personnel?.staffingPreplans?.[now.day]||{};
  const planUnits=settings.personnel?.staffingPlanIntegrated&&g.OperationsStaffing?g.OperationsStaffing.planningUnits(items):[];
  const valid=(Array.isArray(settings.seasons)?settings.seasons:[]).filter(s=>s.start&&s.end&&s.start<=s.end);const winter=!valid.length||valid.some(s=>s.type==='winter'&&s.start<=now.day&&now.day<=s.end);
  const schedule=Array.isArray(report?.schedule)?report.schedule.filter(x=>x.type==='lift'):[],known=schedule.length>0;
  const planned=lifts.filter(item=>{
   if(!winter)return false;
   const h=rules.effectiveHours(item,{...report?.weather,day:now.day,hour:Math.floor(now.minute/60),minute:now.minute%60},settings);
   const p=schedule.find(x=>x.id!=null&&item.id!=null&&String(x.id)===String(item.id)||x.name===item.name),l=snapshot?.lifts?.find(x=>x.name===item.name);
   const observed=(report?.observations?.[item.id]||[]).some(o=>o.status==='open');
   const hadOperation=!!l?.seenOpen||observed||item.status==='open'&&h.start<=now.minute&&now.minute<h.end;
   const night=(report?.plan?.evening||[]).some(e=>e.eligible&&e.planned!==false&&!e.cancelled&&e.members?.some(m=>m.eligible&&(String(m.id)===String(item.id)||m.key===item.name)));
   const evening=!!l?.evening&&(l.eveningSeen||!l.evening.cancelled);
   if(hadOperation)return true;
   if(night||evening)return true;
   const unit=planUnits.find(u=>u.item?.id===item.id),mode=unit?g.OperationsStaffing.planMode(settings.personnel,now.day,unit.name,settings):pre[item.name];
   if(mode==='closed')return false;
   if(h.end<=h.start)return false;
   if(p)return (p.status==='open'||Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.end>p.start);
   if(mode==='weather'||item.technical_fault)return false;
   const notice=rules.activeNotice?.(item,{...report?.weather,day:now.day,hour:Math.floor(now.minute/60),minute:now.minute%60});
   if(notice?.status==='closed')return false;
   if(unit&&mode==='full'){const m=settings.personnel,season=valid.find(x=>x.type==='winter'&&x.start<=now.day&&now.day<=x.end);if(!['weltcup','kaiserfels'].includes(unit.team)||m.staffingPreplans?.[now.day]?.[unit.name]==='full'||(season&&m.staffingSeasons?.[season.start]?.[unit.name]))return true;}
   return item.status==='open'||item.status==='preparing';
  });
  return {count:planned.length,provisional:!known,names:planned.map(x=>x.name)};
 }
 function runningLifts(items,report,settings,snapshot,now,rules){
  if(snapshot&&Array.isArray(snapshot.lifts))return snapshot.lifts.filter(l=>['operation','evening'].includes(l.phase)).length;
  if(!items.length)return null;
  const context={...report?.weather,day:now.day,hour:Math.floor(now.minute/60),minute:now.minute%60};
  return items.filter(x=>{
   if(x.type!=='lift'||x.technical_fault)return false;
   const h=rules.effectiveHours(x,context,settings);
   if(x.status==='open'&&h.start<=now.minute&&now.minute<h.end)return true;
   const group=(report?.plan?.evening||[]).find(e=>e.eligible&&e.planned!==false&&!e.cancelled&&e.members?.some(m=>m.eligible&&(String(m.id)===String(x.id)||m.key===x.name)));
   const asMin=v=>typeof v==='string'&&/^\d{2}:\d{2}$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):NaN;
   return !!group&&(x.status==='open'||x.night_enabled)&&asMin(group.start)<=now.minute&&now.minute<asMin(group.end);
  }).length;
 }
 g.AdminOverview={comparePistes,plannedLifts,runningLifts};
})(globalThis);
