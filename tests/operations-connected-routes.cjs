const assert=require('node:assert/strict');
require('../js/operations-rules.js');const R=globalThis.OperationsRules;
const lifts=Object.keys(R.lifts).filter(n=>n!=='Dorfbahn St. Jakob'),pistes=Object.keys(R.snow),rows=[...lifts.map(name=>({id:name,name,type:'lift',status:'closed'})),...pistes.map(k=>({id:k,name:'Piste '+k,type:'piste',status:'closed'})),...['Tiroler Hütte','Steineralm','Steilhangrast','Steinkopfhütte','Kiosk Übungshang'].map(name=>({id:name,name,type:'hut',status:'closed'})),...['SkiMovie Slalom','Übungshang St. Jakob'].map(name=>({id:name,name,type:'offer',status:'closed'}))];
const weather={day:'2026-12-25',hour:12,minute:0,gust:10,code:0,direction:0,snow:120,valleySnow:100,visibility:10000};
function state(closed=[],w={},settings={}){const r=R.evaluate(rows,{...weather,...w},{main:true,demand:'normal',weekend:true,locks:Object.fromEntries(closed.map(x=>[x,true])),...settings});return Object.fromEntries(rows.map(x=>[x.id,r.find(y=>y.id===x.id)?.to||x.status]));}
const bowl=['Muldenlift','5','9','9a','9b','10','11','11a','Tiroler Hütte','Steineralm','SkiMovie Slalom'];
const blocked=['Kaiserbodenlift','Wettersteinbahn','Spitzalmbahn','Steinalmlift','Kaisersteinbahn II'];
let a=state(blocked);for(const k of bowl)assert.equal(a[k],'closed',k+' blocked access');
assert.equal(a['11b'],'open','Dorfalmbahn still supplies valley piste');
a=state(lifts);for(const k of [...bowl,'11b','11c','Steilhangrast'])assert.equal(a[k],'closed',k+' all lifts closed');assert.equal(a['20'],'open','independent valley practice slope');
a=state(lifts.filter(x=>x!=='Muldenlift'));assert.equal(a.Muldenlift,'closed','isolated self-cycle cannot provide guest access');
a=state(['Wettersteinbahn','Steinalmlift','Spitzalmbahn']);for(const k of ['5','9','9b','10','Muldenlift'])assert.equal(a[k],'open',k+' summit alternative');assert.equal(a['9a'],'closed','ridge closed');
a=state(['Kaisersteinbahn II','Kaiserbodenlift']);for(const k of ['5','9','9a','9b','Muldenlift'])assert.equal(a[k],'open',k+' ridge alternative');assert.equal(a['10'],'closed','summit closed');
a=state([],{snow:0,valleySnow:0});for(const k of ['Kaiserbodenlift','Muldenlift','Steinalmlift','Hochkopflift','Schartenlift','Übungshang'])assert.equal(a[k],'closed',k+' no usable slope');
a=state(['Spitzalmbahn'],{gust:100,direction:0,nextGust:10});assert.equal(a.Schartenlift,'closed');for(const k of ['12','13','14','15','16','17','18','19'])assert.equal(a[k],'closed','hard feeder closure: '+k);
console.log('Connected Mulden routes, alternative access, valley independent offers, all lifts closed, drag lifts without runs, permanent feeder closures passed');
// Individually suitable slots do not suffice when feeder and downstream
// lift are never simultaneously available. Direction-sensitive model.
const separated=[{t:'2026-12-25T12:15',g:75,direction:9,code:0},{t:'2026-12-25T12:30',g:75,direction:9,code:0},{t:'2026-12-25T12:45',g:75,direction:78,code:0},{t:'2026-12-25T13:00',g:75,direction:78,code:0}];
a=state([],{gust:90,direction:45,stepMinutes:15,series:separated},{directionModel:'map',windFactors:{Spitzalmbahn:.8,Schartenlift:.8},localLimits:{Spitzalmbahn:58,Schartenlift:58}});assert.equal(a.Spitzalmbahn,'preparing');assert.equal(a.Schartenlift,'closed','no simultaneous weather window');
console.log('Non-overlapping weather windows regression passed');
for(let i=0;i<lifts.length;i++)for(let j=i;j<lifts.length;j++){
 const z=state([...new Set([lifts[i],lifts[j]])]);
 const summit=z['Kaisersteinbahn II']==='open'||z.Kaiserbodenlift==='open',ridge=['Wettersteinbahn','Steinalmlift','Spitzalmbahn'].some(k=>z[k]==='open');
 const entry=summit&&z['10']==='open'||ridge&&z['9a']==='open',bowl=z['9']==='open'||z['9b']==='open';
 if(z.Muldenlift==='open')assert.ok(entry&&bowl&&z['5']==='open','Mulden access and exit for '+lifts[i]+'/'+lifts[j]);
 if(z['10']==='open')assert.ok(summit&&bowl&&z['5']==='open');
 if(z['9a']==='open')assert.ok(ridge&&bowl&&z['5']==='open');
 if(z['9']==='open'||z['9b']==='open')assert.ok(entry&&z['5']==='open');
}
console.log('All single and paired lift closure combinations checked for bowl access and return');
