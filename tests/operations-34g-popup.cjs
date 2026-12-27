const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const map=fs.readFileSync('map.html','utf8'),admin=fs.readFileSync('admin.html','utf8');
for(const html of [map,admin])for(const x of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))if(x[1].trim())new vm.Script(x[1]);
const names=map.match(/const pisteNames=\{[^}]*\};/)[0],desc=map.match(/const pisteDescriptions=\{[^}]*\};/)[0];
const iconFns=map.slice(map.indexOf('const customMapIcons='),map.indexOf('function popupPrefix('));
const popup=map.slice(map.indexOf('function updateLiftPopup()'),map.indexOf("liftPopup.querySelector('.lp-close').onclick"));
const makePiste=(number,key)=>{const extra={removed:false,remove(){this.removed=true;}};return {dataset:{number,name:'Piste '+number,status:'closed'},_item:{map_icon_key:key},classList:{contains:c=>c==='piste'},matches:q=>q.split(',').includes('.piste'),_mapMarker:{querySelector:q=>q==='.custom-piste-icon'?extra:null},extra};};
const elements=new Map(),node=()=>({style:{setProperty(){}},textContent:'',innerHTML:''});
const context={window:{},document:{querySelector:()=>null},liftPopup:{classList:{remove(){},toggle(){},add(){}},style:{setProperty(){}},querySelector:k=>{if(!elements.has(k))elements.set(k,node());return elements.get(k);}},mapLabels:{closed:'Geschlossen'},liftTypes:{},safeMapText:String,addNightPopup(){},positionLiftPopup(){}};
vm.createContext(context);vm.runInContext(names+desc+iconFns+popup+'globalThis.api={mapIconURL,applyCustomMapIcon,updateLiftPopup};',context);
for(const key of ['red','blue','black',null]){
 const g=makePiste('2b',key);context.selected=g;
 assert.equal(context.api.mapIconURL(g),null);
 context.api.applyCustomMapIcon(g);assert.equal(g.extra.removed,true);
 context.api.updateLiftPopup();
 assert.equal(elements.get('.lp-icon').style.display,'none');
 assert.equal(elements.get('.lp-name').textContent,'2b Kaiserfelsabfahrt');
 assert.equal(elements.get('.lp-type').textContent,'Skipiste rot, geschlossen');
 assert.match(elements.get('.lp-body').innerHTML,/Oberer Abschnitt der Sennerabfahrt\./);
 assert.match(elements.get('.lp-body').innerHTML,/Schwierigkeit:<\/b> mittel/);
}
context.selected=makePiste('2',null);context.api.updateLiftPopup();assert.equal(elements.get('.lp-icon').style.display,'none');assert.equal(elements.get('.lp-name').textContent,'2 Sennerabfahrt');
assert.match(context.api.mapIconURL(makePiste('4','blue')),/blue-white.png$/);
assert.match(context.api.mapIconURL(makePiste('2b','race')),/race-white.png$/);
assert.match(admin,/<option value="kaiserstein:piste:2b">2b Kaiserfelsabfahrt<\/option>/);
assert.equal(fs.readFileSync('js/operations-rules.js','utf8'),fs.readFileSync('supabase/functions/operations/operations-rules.js','utf8'));
console.log('3.4g: 2b named Kaiserfelsabfahrt, redundant difficulty icon removed from map and popup, description/difficulty retained, Piste 2 identical popup style, other custom symbols preserved, admin and backend consistent.');
