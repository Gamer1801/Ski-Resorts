const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('../js/operations-view.js');
const src=fs.readFileSync('js/operations.js','utf8');
const css=fs.readFileSync('css/operations.css','utf8');
const admin=fs.readFileSync('admin.html','utf8');
const detail=(label,open,key,parent=null)=>({
 open,dataset:key?{viewKey:key}:{},
 parentElement:{closest:()=>parent},
 querySelector:()=>({getAttribute:()=>null,textContent:label})
});
const scroller=(id,left,top)=>({id,className:'op-personnel-table',dataset:{},scrollLeft:left,scrollTop:top});
const container=(details,scrolls)=>({querySelectorAll:s=>s==='details'?details:scrolls});
const first=detail('Reserve und gebundene Bereitschaft (3)',true),nested=detail('Einzelheiten',false,null,first),rec=detail('Mehr Details',true,'rec:resort_items:10'),rec2=detail('Mehr Details',false,'rec:resort_items:11'),scroll=scroller('op-live-scroll',50,170);
const state=OperationsView.capture(container([first,nested,rec,rec2],[scroll]));
const later=detail('Reserve und gebundene Bereitschaft (5)',false),laterNested=detail('Einzelheiten',true,null,later),laterRec=detail('Mehr Details',false,'rec:resort_items:10'),laterRec2=detail('Mehr Details',true,'rec:resort_items:11'),newScroll=scroller('op-live-scroll',0,0);
OperationsView.restore(container([later,laterNested,laterRec2,laterRec],[newScroll]),state);
assert.equal(later.open,true);assert.equal(laterNested.open,false);assert.equal(laterRec.open,true);assert.equal(laterRec2.open,false);
assert.deepEqual([newScroll.scrollLeft,newScroll.scrollTop],[50,170]);

// Immediate navigation uses cache even while background reads are underway.
const actions=[];
const navState={tab:'Übersicht',busy:true,run:{readBusy:true},opPhoneOpen:true,phoneRefreshPending:true,opPhoneJump:false,dayHoursDirty:false,noticeDraftDirty:false,windScroll:null,opMenuGroup:null,navigationLoading:null,error:'',
 window:{matchMedia:()=>({matches:true})},root:{querySelector:()=>null},
 render:()=>actions.push('render:'+navState.tab),loadNavigationPage:t=>actions.push('fetch:'+t)};
vm.createContext(navState);
vm.runInContext(src.slice(src.indexOf('function navigateTo(next){'),src.indexOf('function loadNavigationPage(next){')),navState);
navState.navigateTo('Anlagenablauf');
assert.equal(navState.tab,'Anlagenablauf');assert.deepEqual(actions,['render:Anlagenablauf']);
assert.equal(navState.run.pendingNavigationLoad,'Anlagenablauf');assert.equal(navState.opPhoneOpen,false);
navState.busy=false;navState.navigateTo('Funkbuch');
assert.deepEqual(actions,['render:Anlagenablauf','render:Funkbuch','fetch:Funkbuch']);
navState.busy=true;navState.run.readBusy=false;navState.navigateTo('Tagesplan');
assert.equal(navState.tab,'Funkbuch');assert.equal(navState.run.pendingNavigation,'Tagesplan');

// A read updates only the current content, never recreates the menu or header.
assert.match(src,/else if\(!sameTab\)\{\s*opMenuGroup=null;\s*const nav=root.querySelector\('\.op-nav-wrap'\)/);
assert.match(src,/if\(!sameTab\|\|!preserve\|\|renderedContent!==content\)/);
assert.match(src,/OperationsView\.restore\(target,viewState\)/);
assert.match(src,/phoneEditing\(\).*root\.contains\(el\)/);
assert.match(css,/\.op-menu-sub\{display:grid;grid-template-columns:minmax\(0,1fr\);gap:3px/);
assert.match(admin,/operations-view\.js\?v=3\.2d.*operations\.js\?v=3\.2d/);

// All independent queries start together rather than waiting one by one.
(async()=>{
 const inflight=[],resolvers={};
 const req=name=>{inflight.push(name);return new Promise(resolve=>resolvers[name]=resolve)};
 const ctx={tab:'Übersicht',date:()=>'2026-12-24',day:'',settings:{old:true},report:null,items:[],weather:null,currentPublicNotice:null,
  q:x=>x,sb:{from(table){return {select(){return {eq(){return {single:()=>req(table),maybeSingle:()=>req(table)}}}}}}},loadItems:()=>req('items'),isStaffLiveTab:()=>true,loadStaffLiveRow:()=>req('staff'),loadRadioLog:()=>req('radio')};
 vm.createContext(ctx);
 vm.runInContext(src.slice(src.indexOf('async function refresh(){'),src.indexOf('function button(',src.indexOf('async function refresh(){'))),ctx);
 const refresh=ctx.refresh();
 assert.deepEqual(inflight,['operations_state','operations_reports','items','notices','staff','radio']);
 resolvers.operations_state({settings:{new:true}});resolvers.operations_reports({report:{weather:{gust:10}}});resolvers.items([{id:1}]);resolvers.notices({id:2});resolvers.staff();resolvers.radio();
 await refresh;assert.equal(ctx.settings.new,true);assert.equal(ctx.items[0].id,1);assert.equal(ctx.weather.gust,10);
 console.log('View: nested details, sorting changes, scroll retention, immediate navigation, write guard, parallel queries');
})().catch(err=>{console.error(err);process.exitCode=1;});
