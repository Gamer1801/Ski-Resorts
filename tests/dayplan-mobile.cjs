const assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/operations.js','utf8');
const css=fs.readFileSync('css/operations.css','utf8');
const row=(id,type,name)=>({id,type,name,regular:{start:480,end:990},start:540,end:975});
const report={evaluatedAt:'2026-12-24T11:00:00Z',schedule:[row(1,'lift','Kaisersteinbahn I'),row(10,'piste','Piste 10'),row(2,'piste','Piste 2')],plan:{evening:[{planned:true,start:'18:00',end:'22:00',state:'planned',members:[{id:1,eligible:true},{id:2,eligible:false}]}]}};
require('../js/admin-overview.js');
const c={report,esc:String,localTime:String,nightParts:()=>({hour:12,minute:0}),AdminOverview:globalThis.AdminOverview};
vm.createContext(c);
vm.runInContext(source.slice(source.indexOf('function renderSchedule(){'),source.indexOf('let seasonDraft=null;')),c);
const markup=c.renderSchedule();
const axes=[...markup.matchAll(/<div class="dp-axis dp-phone-axis">([\s\S]*?)<\/div>/g)];
assert.equal(axes.length,3);
for(const [,axis] of axes){
 assert.equal((axis.match(/<span /g)||[]).length,5);
 assert.match(axis,/left:0%">08:00/);assert.match(axis,/left:100%">22:00/);
}
assert.equal((markup.match(/class="dp-track"/g)||[]).length,3);
assert.match(markup,/dp-bar dp-regular/);assert.match(markup,/dp-bar dp-day/);
assert.match(markup,/dp-bar dp-night/);assert.match(markup,/dp-bar dp-block/);
assert.match(markup,/class="dp-now"/);
assert.ok(markup.indexOf('Piste 2</strong>')<markup.indexOf('Piste 10</strong>'));
assert.match(css,/\.dp-track\{display:block;margin:0 16px/);
assert.doesNotMatch(css,/\.dp-track\{[^}]*display:none/);
console.log('Day plan mobile: per-row compact axis, exact shared scale, all time bars and assessment marker, sorted pistes');
