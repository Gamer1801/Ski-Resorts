(function(g){
'use strict';
const essential=new Set(['Kaisersteinbahn I','Kaisersteinbahn II','Jägerwaldbahn','Kaiserbodenlift']);
function resolve(x,s){
 const raw=Number(s.priorities?.[x.id]);
 const base=Number.isInteger(raw)&&raw>=1&&raw<=5?raw:3;
 const piste=x.type==='piste'&&(x.map_key?.split(':').pop()||x.name?.match(/^\d+[a-z]?\b/i)?.[0]);
 const school=!!(s.families||s.beginners);
 const core=(x.type==='lift'&&essential.has(x.name))||piste==='1';
 const practice=(x.type==='lift'&&['Übungshang','Übungshanglift'].includes(x.name))||piste==='20';
 const effective=school&&core?5:school&&practice?Math.max(base,4):base;
 return {base,effective,reason:school&&core?'Skischulbetrieb Kaiserstein – Kapazität und Zugang zur Mittelstation':school&&practice?'Anfängerangebot St. Jakob':'Grundpriorität'};
}
g.OperationsPriority={resolve};if(typeof module!=='undefined')module.exports=g.OperationsPriority;
})(globalThis);
