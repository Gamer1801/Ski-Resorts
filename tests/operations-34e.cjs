const assert=require('node:assert/strict'),fs=require('node:fs');
require('../js/operations-rules');
const R=globalThis.OperationsRules;
const all=[...Object.keys(R.lifts).map(name=>({name,type:'lift'})),...Object.keys(R.snow).map(name=>({name:'Piste '+name,type:'piste',map_key:'kaiserstein:piste:'+name})),{name:'Kaiserfelshütte',type:'hut'}].map((x,i)=>({...x,id:String(i),status:'open'}));
const w={day:'2026-12-27',hour:11,minute:0,gust:14,direction:0,code:0,visibility:4000,snow:150,valleySnow:100},s={main:true,weekend:true,demand:'high'};
const id=n=>all.find(x=>x.name===n).id;
const evaluate=(items,settings={},weather=w)=>{const recs=R.evaluate(items,weather,{...s,...settings});return {recs,state:n=>recs.find(r=>r.id===id(n))?.to??items.find(x=>x.id===id(n))?.status,rec:n=>recs.find(x=>x.id===id(n))};};
for(const upper of ['open','closed','preparing'])for(const lower of ['open','closed','preparing'])for(const lift of ['open','closed','preparing']){
 const items=all.map(x=>({...x,status:x.name==='Piste 2b'?upper:x.name==='Piste 2'?lower:x.name==='Kaiserfelsbahn'?lift:x.name==='Kaiserfelshütte'||x.name==='Piste 4'?'closed':'open'}));
 const result=evaluate(items,{locks:{[id('Piste 2')]:true,[id('Kaiserfelsbahn')]:true}});
 const expected=(lower==='open'||lift==='open')?'open':'closed';
 assert.equal(result.state('Kaiserfelshütte'),expected,JSON.stringify({upper,lower,lift}));
 assert.equal(result.state('Piste 4'),lower==='open'?'open':'closed');
 const available=lower==='open'||lift==='open';
 assert.equal(result.state('Piste 2b'),available?'open':'closed');
 if(!available&&upper==='open'){const detail=result.rec('Piste 2b').detail;assert.match(detail,/Kaiserfelsbahn:/);assert.match(detail,/Piste 2:/);}
 if(expected==='open'){const text=result.rec('Kaiserfelshütte').detail;for(const label of ['Piste 2b:','Kaiserfelsbahn:','Piste 2:'])assert.ok(text.includes(label));}
}
const closedUpper=all.map(x=>x.name==='Piste 2b'?{...x,status:'closed'}:x);
const closure=evaluate(closedUpper);
assert.equal(closure.state('Kaiserfelshütte'),'open');
assert.equal(closure.state('Piste 2b'),'open');
assert.equal(closure.state('Piste 4'),'open');
assert.equal(evaluate(all.filter(x=>x.name!=='Piste 2b')).state('Kaiserfelshütte'),'closed');
assert.equal(evaluate([...all,{...all.find(x=>x.name==='Piste 2b'),id:'duplicate'}]).state('Kaiserfelshütte'),'closed');
// Direct dependency only: if Piste 2 is explicitly locked open, closing
// Piste 1 independently must not impose an extra direct closure on Piste 4.
const lockedLower=all.map(x=>x.name==='Piste 1'?{...x,status:'closed'}:x);
assert.equal(evaluate(lockedLower,{locks:{[id('Piste 1')]:true,[id('Piste 2')]:true}}).state('Piste 4'),'open');
assert.equal(evaluate(all,{snow:{'4':0}}).state('Piste 4'),'closed');
assert.equal(evaluate(all,{extreme:true}).state('Piste 2b'),'closed');
assert.equal(R.pisteKey({name:'Piste 2b'}),'2b');assert.equal(R.pisteKey({name:'Sennerabfahrt (oberer Abschnitt)'}),'2b');assert.equal(R.pisteKey({name:'Kaiserfelsabfahrt'}),'2b');assert.equal(R.pisteKey({name:'2b - Kaiserfelsabfahrt'}),'2b');assert.equal(R.pisteKey({name:'Andere Bezeichnung',map_key:'kaiserstein:piste:2b'}),'2b');
assert.equal(R.pisteKey({name:'Sennerabfahrt'}),'2');
assert.equal(R.snow['2b'],R.snow['2']);
for(const f of ['operations-rules.js','operations-attendance.js'])assert.equal(fs.readFileSync('js/'+f,'utf8'),fs.readFileSync('supabase/functions/operations/'+f,'utf8'));
const map=fs.readFileSync('map.html','utf8'),admin=fs.readFileSync('admin.html','utf8');assert.match(map,/data-name="Piste 2b" data-number="2b"/);assert.match(map,/"2": \[1132, 522\]/);assert.match(admin,/value="kaiserstein:piste:2b"/);
console.log('3.4f: 27 access permutations; mandatory Piste 2b; alternatives Kaiserfelsbahn/Piste 2; 4 only directly requires 2; missing or duplicate station mapping; automatic 2b + extreme weather; map and server parity');
const simultaneous=all.map(x=>['Piste 2','Piste 2b','Piste 4','Kaiserfelshütte','Kaiserfelsbahn'].includes(x.name)?{...x,status:'closed'}:x);
const joint=evaluate(simultaneous);
for(const n of ['Piste 2','Piste 2b','Piste 4','Kaiserfelshütte'])assert.equal(joint.rec(n)?.to,'open',n);
assert.equal(evaluate(simultaneous,{minimums:{'2':110}}).state('Piste 2b'),'closed');
assert.equal(evaluate(simultaneous,{snow:{'2':0}}).state('Piste 2b'),'closed');
assert.equal(evaluate(simultaneous,{}, {...w,valleySnow:29}).state('Piste 2b'),'closed');
assert.equal(evaluate(simultaneous,{}, {...w,code:95}).state('Piste 2b'),'closed');
console.log('3.4h: simultaneous four openings, inherited snow settings, valley snow and extreme weather');
