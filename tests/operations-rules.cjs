const assert=require('node:assert/strict');require('../js/operations-rules.js');const R=globalThis.OperationsRules;
const items=[...Object.keys(R.lifts).filter(n=>n!=='Dorfbahn St. Jakob').map(name=>({name,type:'lift'})),...Object.keys(R.snow).map(name=>({name,type:'piste'}))].map((x,i)=>({...x,id:String(i),status:'closed'}));
const weather={gust:14,direction:0,code:0,visibility:30000,snow:245,valleySnow:155,nextGust:14};const settings={main:true,demand:'veryhigh',weekend:true};
function test(w,s={}){const result=R.evaluate(items,{...weather,...w},{...settings,...s});const states=Object.fromEntries(items.map(x=>[x.name,x.status]));for(const r of result)states[r.name]=r.to;return {states,connections:result.connections};}
let a=test({});assert.equal(Object.values(a.states).filter(x=>x==='open').length,45);assert.deepEqual(a.connections,['open','open']);
a=test({gust:96,direction:270,nextGust:96});for(const k of ['Kaisersteinbahn II','Wettersteinbahn','Spitzalmbahn','Steinkopfbahn','Hochkopflift','Schartenlift'])assert.equal(a.states[k],'closed');assert.deepEqual(a.connections,['closed','closed']);
a=test({gust:125});assert.equal(Object.values(a.states).filter(x=>x==='open').length,0);
a=test({},{snow:{'17':0}});assert.equal(a.states.Hochkopflift,'closed');
a=test({},{snow:{'14':0}});assert.equal(a.states.Schartenlift,'closed');
a=test({},{demand:'low',main:false});assert.equal(a.states.Muldenlift,'closed');assert.equal(a.states.Übungshang,'closed');
a=test({},{main:false,weekend:false});assert.equal(a.states['3'],'closed');assert.equal(a.states['16a'],'open');
console.log('Rules scenarios passed');
a=test({gust:92,direction:270,nextGust:40});for(const k of ['Spitzalmbahn','Steinkopfbahn','Hochkopflift','Schartenlift','12','13','14','15','16','17','18','19'])assert.equal(a.states[k],'preparing',k);
a=test({},{demand:'low',main:false});assert.equal(a.states.Steinalmlift,'closed');a=test({gust:80,direction:270,nextGust:40},{demand:'low',main:false});assert.equal(a.states.Steinalmlift,'open');console.log('Temporary dependencies passed');
a=test({gust:90.4,nextGust:92,hour:8,series:[{t:'2026-12-15T09:00',g:92},{t:'2026-12-15T12:00',g:50},{t:'2026-12-15T13:00',g:45}]});assert.equal(a.states.Spitzalmbahn,'preparing');assert.equal(a.states.Wettersteinbahn,'preparing');console.log('Full day forecast passed');

assert.equal(R.wind('Steinkopfbahn',{gust:72,direction:270},{}).bad,true);assert.equal(R.wind('Spitzalmbahn',{gust:72,direction:270},{}).bad,false);assert.equal(R.wind('Hochkopflift',{gust:90,direction:0},{}).bad,false);assert.equal(R.wind('Hochkopflift',{gust:90,direction:270},{}).bad,true);console.log('Local wind tests passed');

a=test({},{locks:{[items.find(x=>x.name==='Kaisersteinbahn I').id]:true}});assert.equal(a.connections[0],'open');
a=test({},{snow:{'6':0,'6a':0}});assert.equal(a.states['6b'],'open');
a=test({},{demand:'low',main:true});assert.equal(a.states.Muldenlift,'open');
console.log('New dependency tests passed');
for(const k of Object.keys(R.lifts)){if(k==='Kaiserfelsbahn'){assert.equal(R.wind(k,{gust:60,direction:0},{directionModel:'map'}).gust,R.wind(k,{gust:60,direction:90},{directionModel:'map'}).gust);continue;}assert.ok(Number.isFinite(R.axes[k]));const axis=R.axes[k];assert.ok(R.wind(k,{gust:60,direction:axis},{directionModel:'map'}).gust<R.wind(k,{gust:60,direction:axis+90},{directionModel:'map'}).gust);}
console.log('Map axis tests passed');

a=test({gust:92,direction:270,nextGust:40});assert.deepEqual(a.connections,['preparing','preparing']);
a=test({gust:92,direction:270,nextGust:40},{snow:{'11':0,'11a':0}});assert.equal(a.connections[0],'closed');
console.log('Connection preparation tests passed');
const series=R.testWindSeries('2026-12-15',570,[95,55,35,30],270,0);
assert.equal(series[0].g,95);assert.equal(series[1].g,85);assert.equal(series[4].g,55);assert.equal(series[12].g,30);assert.equal(series.at(-1).g,30);assert.equal(series.at(-1).t,'2026-12-15T23:45');
assert.equal(R.testWindSeries('2026-12-15',1435,[95,55,35,30],270,0).length,1);
const improving=test({hour:9,minute:30,gust:95,direction:270,series});assert.equal(improving.states.Wettersteinbahn,'preparing');
const persistent=test({hour:9,minute:30,gust:95,direction:270,series:R.testWindSeries('2026-12-15',570,[95,95,95,95],270,0)});assert.equal(persistent.states.Wettersteinbahn,'closed');
// Realistic hut fixture: initially closed, but reachable via the Hochkopf return route.
items.push({id:'hut-test',name:'Steinkopfhütte',type:'hut',status:'closed'});
const lockLift=k=>({[items.find(x=>x.name===k).id]:true});
a=test({},{locks:lockLift('Steinkopfbahn')});assert.equal(a.states.Hochkopflift,'open');assert.equal(a.states['16'],'open');assert.equal(a.states.Steinkopfhütte,'open');
a=test({},{locks:{...lockLift('Steinkopfbahn'),'hut-test':true}});assert.equal(a.states['16'],'closed');
a=test({},{locks:lockLift('Steinkopfbahn'),snow:{'19':0,'16a':0}});assert.equal(a.states.Hochkopflift,'closed');
a=test({},{locks:lockLift('Steinkopfbahn'),snow:{'16a':0}});assert.equal(a.states.Hochkopflift,'open');
a=test({},{locks:{...lockLift('Steinkopfbahn'),...lockLift('Schartenlift')},snow:{'16a':0}});assert.equal(a.states.Hochkopflift,'closed');
a=test({},{locks:lockLift('Dorfalmbahn'),main:false,demand:'low'});assert.equal(a.states.Übungshang,'open');assert.equal(a.connections[1],'closed');
a=test({},{locks:{...lockLift('Kaisersteinbahn II'),...lockLift('Steinkopfbahn')}});assert.equal(a.connections[0],'open');
console.log('Additional return route and replacement tests passed');
const noticeWeather={...weather,hour:10,minute:0};
const noticeSettings={...settings,main:false,demand:'low'};
const normalRecs=R.evaluate(items,noticeWeather,noticeSettings);
assert.equal(R.notice(items,normalRecs,noticeWeather,noticeSettings),'');
const stormWeather={...noticeWeather,gust:96,direction:270,nextGust:96};
const stormNotice=R.notice(items,R.evaluate(items,stormWeather,noticeSettings),stormWeather,noticeSettings);
assert.ok(stormNotice.includes('Wettersteinbahn'));assert.ok(!stormNotice.includes('Muldenlift'));assert.ok(!stormNotice.includes('Übungshang'));
assert.equal(R.notice(items,[],{...stormWeather,hour:17},noticeSettings),'');
console.log('Public notice tests passed');
