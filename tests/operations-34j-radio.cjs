const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/operations.js','utf8');
const writes={};let renders=0;
const ctx={radioKind:'important',localStorage:{setItem:(k,v)=>writes[k]=v},render:()=>renders++};
vm.createContext(ctx);
vm.runInContext(source.slice(source.indexOf('function patrolRadio('),source.indexOf('function radioAreaFor(')),ctx);
const msg=(key,kind='summary',extra={})=>({key,kind,source:'Piste 4',body:'Arbeitsmeldung',...extra});
const routine=['pistendienst-auftrag-secure-4-morning','pistendienst-start-secure-4-morning','pistendienst-done-secure-4-morning','pistendienst-start-net-up-Weltcup','pistendienst-done-net-down-Kaiserfelsbahn','pistendienst-start-remove-4-720'];
for(const k of routine){
 const e=msg(k);
 assert.equal(ctx.importantRadio(e),false,k);
 assert.equal(ctx.matchesRadioKind(e,'patrol'),true,k);
 assert.equal(ctx.matchesRadioKind(e,'all'),false,k);
 assert.equal(ctx.matchesRadioKind(e,'summary'),false,k);
}
for(const k of ['erste-hilfe-A','helikopter-A','rettung-fertig-A','rettungshalt-A-Weltcup','pistendienst-auftrag-avalanche-4','pistendienst-start-incident-release-A']){
 const e=msg(k);
 assert.equal(ctx.importantRadio(e),true,k);
 assert.equal(ctx.matchesRadioKind(e,'patrol'),true,k);
}
for(const e of [msg('dienstbeginn'),msg('ablöse-wartet-A'),msg('ablöse-start-A-690'),msg('personalhalt-A-500'),msg('', 'manual'),msg('', 'fault'),msg('', 'auto',{phase:'loading'}),msg('', 'warning',{phase:'weather',duration:15})]){
 assert.equal(ctx.importantRadio(e),true,JSON.stringify(e));
 assert.equal(ctx.matchesRadioKind(e,'patrol'),false,JSON.stringify(e));
}
assert.equal(ctx.importantRadio(msg('','warning',{phase:'weather',duration:5})),false);
assert.equal(ctx.importantRadio(msg('','auto',{phase:'preparation'})),false);
assert.equal(ctx.matchesRadioKind(msg('','manual',{source:'Pisten- und Rettungsdienst Kaiserstein'}),'patrol'),true);
assert.equal(ctx.importantRadio(msg('','fault',{source:'Pisten- und Rettungsdienst Kaiserstein'})),true);
ctx.setRadioKind('patrol');
assert.equal(ctx.radioKind,'patrol');
assert.equal(writes['kaiserstein-radio-kind'],'patrol');
assert.equal(renders,1);
assert.match(ctx.renderRadioFilters(),/data-radio-filter="patrol" aria-pressed="true">Pistendienst/);
ctx.setRadioKind('invalid');assert.equal(ctx.radioKind,'patrol');
assert.match(source,/filter\(operationRadio\)\.slice\(0,8\)/);
assert.match(source,/matchesRadioKind\(e,radioKind\)/);
console.log('3.4j: Routine filtered, emergency retained, previous filters and stored selection intact');
