const assert=require('node:assert/strict');require('../js/operations-rules.js');const R=globalThis.OperationsRules;
const items=[...Object.keys(R.lifts).map(name=>({name,type:'lift'})),...Object.keys(R.snow).map(name=>({name,type:'piste'}))].map((x,i)=>({...x,id:String(i),status:'closed'}));
const weather={gust:14,direction:0,code:0,visibility:30000,snow:245,valleySnow:155,nextGust:14};const settings={main:true,demand:'veryhigh',weekend:true};
function test(w,s={}){const result=R.evaluate(items,{...weather,...w},{...settings,...s});const states=Object.fromEntries(items.map(x=>[x.name,x.status]));for(const r of result)states[r.name]=r.to;return {states,connections:result.connections};}
let a=test({});assert.equal(Object.values(a.states).filter(x=>x==='open').length,44);assert.deepEqual(a.connections,['open','open']);
a=test({gust:96,direction:270,nextGust:96});for(const k of ['Kaisersteinbahn II','Wettersteinbahn','Spitzalmbahn','Steinkopfbahn','Hochkopflift','Schartenlift'])assert.equal(a.states[k],'closed');assert.deepEqual(a.connections,['closed','closed']);
a=test({gust:125});assert.equal(Object.values(a.states).filter(x=>x==='open').length,0);
a=test({},{snow:{'17':0}});assert.equal(a.states.Hochkopflift,'closed');
a=test({},{snow:{'14':0}});assert.equal(a.states.Schartenlift,'closed');
a=test({},{demand:'low'});assert.equal(a.states.Muldenlift,'closed');assert.equal(a.states.Übungshang,'closed');
a=test({},{main:false,weekend:false});assert.equal(a.states['3'],'closed');assert.equal(a.states['16a'],'closed');
console.log('Rules scenarios passed');
