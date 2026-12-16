const assert=require('node:assert/strict');require('../js/operations-rules.js');const R=globalThis.OperationsRules;
const w={gust:14,direction:0,code:0,visibility:30000,snow:105,valleySnow:75,hour:10};const s={main:false,demand:'normal'};
function rec(name,weather,settings={},status='open'){return R.evaluate([{id:'1',name,type:'offer',status}],{...w,...weather},{...s,...settings})[0];}
let r=rec('Rodelbahn Almspitzhaus',{code:80});assert.equal(r.reason,'Ungeeignete Wetterbedingungen');assert.match(r.detail,/Wettercode 80/);
r=rec('Rodelbahn Kaiserstein',{gust:120,valleySnow:10});assert.equal(r.reason,'Sturmgrenze erreicht');assert.match(r.detail,/unterschritten/);assert.match(r.detail,/120 km\/h/);
r=rec('Wettersteinloipe',{code:75});assert.equal(r.to,'preparing');assert.equal(r.reason,'Schneefall');assert.match(r.detail,/Vorbereitung/);
r=rec('Jakobspassloipe',{code:95});assert.equal(r.reason,'Gewitter');assert.match(r.detail,/Gewitter/);
r=rec('Rodelbahn Kaiserstein',{}, {},'closed');assert.equal(r.reason,'Betriebsvoraussetzungen erfüllt');
