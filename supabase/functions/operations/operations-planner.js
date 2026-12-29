(function(g){
function plan({now,items,recs,settings,weather,previous={}}){
 const minute=now.hour*60+now.minute, actions=[], holds={};
 const desired=new Map(items.map(x=>[x.name,x.status]));
 for(const r of recs)if(r.decision!=='Ignoriert')desired.set(r.name,r.to);
 const context={...weather,...now};
 const rules=g.OperationsRules, frame=rules.dayHours(settings,now.day), outside=rules.dayOutside(settings,context);
 const publicWindow=minute>=510&&minute<=990,active=publicWindow&&!outside;
 for(const r of recs){if(!publicWindow)continue;if(r.decision==='Ignoriert'||r.decision==='Automatisch übernommen'||(weather?.snowBlocked&&r.to==='open'))continue; const item=items.find(x=>x.id===r.id&&r.table!=='ski_connections');const h=rules.effectiveHours(item||{name:r.name},context,settings);const constraint=g.OperationsRules.noticeConstraint(item,context);if((item?.technical_fault&&!(r.faultReopen&&g.OperationsRules.faultDue(item,context)))||settings.locks?.[item?.id]||((constraint&&r.to!==constraint)&&!outside))continue;
 if(outside){
  if(r.to==='closed'&&(r.dayHoursClosure||r.table==='ski_connections')&&!rules.activeNotice(item,context)?.lock)actions.push({...r,minute});
  continue;
 }
 if(r.table==='ski_connections'&&!active)continue;
 const custom=h.source==='Abweichende Betriebszeit';
 const restoration=r.reason==='Ende der Betriebseinschränkung';
 if(!active)continue;
 if((minute<h.start||minute>=h.end)&&!(r.to!=='open'&&constraint===r.to)&&!restoration)continue;
 const key=(r.table||'resort_items')+':'+r.id;
 if(r.to==='open'&&r.from!=='open'){
 const first=previous.holds?.[key]??minute;holds[key]=first;
 const runtime=settings._liveSnapshot?.lifts?.find(l=>l.name===r.name),confirmedReady=(runtime?.closure?.planned||runtime?.closure?.weather)&&!runtime.closure.terminal&&Number.isFinite(runtime.closure.readyAt)&&runtime.closure.readyAt<=minute;
 if(!confirmedReady&&!r.faultReopen&&minute-first<15&&!(custom&&(r.ruleReason||r.reason)!=='Wind / Wetter'))continue;
 }else delete holds[key];
 actions.push({...r,minute});
 }
 const both=['Kaisersteinbahn I','Kaisersteinbahn II'].every(n=>desired.get(n)==='open');
 const drive=previous.drive||(both?'Durchlaufbetrieb':'Umlaufbetrieb');let transition=previous.transition||null;
 if(!weather?.snowBlocked&&active&&both&&drive==='Umlaufbetrieb'&&minute>=690&&minute<=810&&!transition&&settings.allowMiddaySwitch){transition={start:minute,end:minute+20,target:'Durchlaufbetrieb'};}
 if(transition&&(!both||!active||weather?.snowBlocked))transition=null;
 const nextDrive=transition&&minute>=transition.end?transition.target:(!both?'Umlaufbetrieb':drive);
 if(transition&&minute>=transition.end)transition=null;
 if(transition&&active){for(const x of items.filter(x=>['Kaisersteinbahn I','Kaisersteinbahn II'].includes(x.name)&&x.status==='open'&&!settings.locks?.[x.id]&&!x.technical_fault&&!g.OperationsRules.noticeConstraint(x,context))){const idx=actions.findIndex(a=>a.id===x.id);if(idx>=0)actions.splice(idx,1);actions.push({id:x.id,name:x.name,from:x.status,to:'preparing',reason:'Betriebsartenwechsel',minute,forecastMinute:transition.end});}}
 const warnings=recs.filter(r=>r.to==='preparing'&&r.decision!=='Ignoriert').map(r=>r.name+': '+(r.to==='preparing'?'vorübergehend in Vorbereitung':'geschlossen'));
 const evening=g.OperationsEvening.evaluate({now,items,settings,weather});
 for(const x of evening){
 const old=previous.evening?.find(y=>y.id===x.id);
 const end=Number(x.end.slice(0,2))*60+Number(x.end.slice(3));
 const beforeEnd=Number.isFinite(end)&&minute<end;
 // A deliberately cancelled date is a cancellation even on the first evaluation of that day.
 // Removing that exception restores the normal schedule rather than inheriting the cancelled flag.
 x.cancelled=x.state==='blocked'||x.state==='invalid'||(!x.planned&&beforeEnd&&(x.dateOverride===false||(old?.dateOverride!==false&&!!(old?.planned||old?.cancelled))));
 }
 const eveningNotice=g.OperationsEvening.notice(evening,previous.evening||[]);
 const nightActions=g.OperationsEvening.markers(items,evening);
 const returnOnly=[];
 const unsafe=weather&&(weather.gust>=120||weather.code>=95||settings.extreme);
 if(active&&!unsafe){for(const a of actions){const x=items.find(x=>x.id===a.id&&a.table!=='ski_connections');if(x?.type!=='lift'||a.from!=='open'||a.to==='open'||['Personal / Vorbereitung','Starker Schneefall'].includes(a.ruleReason))continue;const local=weather&&g.OperationsRules.wind(x.name,weather,settings);if(!local||!Number.isFinite(local.gust)||local.bad)continue;returnOnly.push({id:x.id,name:x.name,state:'Rückfahrbetrieb prüfen',requiresConfirmation:true,reason:a.reason,publicStatus:a.to});}}
 for(const a of [...actions,...nightActions])if(a.table!=='ski_connections'){const x=items.find(x=>x.id===a.id);a.expectedNotice=x?.operation_notice??null;a.expectedPreviousStatus=x?.notice_previous_status??null;}
 return {actions,nightActions,evening,eveningNotice,dayHours:frame,dayHoursNotice:rules.dayHoursNotice(settings,now.day),returnOnly,holds,drive:nextDrive,transition,notice:warnings.length?'Betriebseinschränkungen: '+warnings.join('; '):null,nightSki:evening.some(x=>x.id!=='rodel'&&x.eligible&&x.state!=='ended'),nightSled:evening.some(x=>x.id==='rodel'&&x.eligible&&x.state!=='ended')};
}
g.OperationsPlanner={plan};
})(typeof window==='undefined'?globalThis:window);
