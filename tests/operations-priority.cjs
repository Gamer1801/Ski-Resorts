const assert=require('node:assert/strict');const P=require('../js/operations-priority.js');
for(const name of ['Kaisersteinbahn I','Kaisersteinbahn II','Jägerwaldbahn','Kaiserbodenlift']){const x={id:'a',type:'lift',name};assert.equal(P.resolve(x,{families:true,priorities:{a:2}}).effective,5);assert.equal(P.resolve(x,{priorities:{a:2}}).effective,2);}
assert.equal(P.resolve({type:'piste',name:'1 Familienabfahrt'},{beginners:true}).effective,5);
assert.equal(P.resolve({type:'piste',name:'1a'},{beginners:true}).effective,3);
assert.equal(P.resolve({id:'a',type:'lift',name:'Muldenlift'},{families:true,priorities:{a:99}}).effective,3);
assert.equal(P.resolve({type:'piste',name:'20 Übungshang'},{beginners:true}).effective,4);
