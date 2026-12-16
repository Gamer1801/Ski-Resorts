(function(g){
'use strict';
const levels=['low','normal','high','veryhigh'];
function resolve(s,day){
 const c=s.demandProfile||{}, weekday=new Date(day+'T12:00:00Z').getUTCDay(), weekend=[0,6].includes(weekday);
 const ranges=String(c.holidays||'').split(/\n/).map(x=>x.trim().split(/\s+bis\s+/));
 const calendar=ranges.some(([a,b=a])=>/^\d{4}-\d{2}-\d{2}$/.test(a)&&/^\d{4}-\d{2}-\d{2}$/.test(b)&&a<=day&&day<=b);
 const holiday=c.holidayMode==='on'||(c.holidayMode!=='off'&&calendar);
 const automatic=c.mode==='auto';
 const demand=automatic?levels[Math.min(3,1+Number(weekend||s.main===true)+Number(holiday))]:(levels.includes(s.demand)?s.demand:'normal');
 return {demand,holiday,weekend,automatic,families:!!c.families||(holiday&&c.autoFamilies!==false),beginners:!!c.beginners||(holiday&&c.autoFamilies!==false),advanced:!!c.advanced};
}
 g.OperationsDemand={resolve};if(typeof module!=='undefined')module.exports=g.OperationsDemand;
})(globalThis);
