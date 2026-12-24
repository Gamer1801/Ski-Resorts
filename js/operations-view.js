(function(g){
 'use strict';
 // Stable keys for collapsible content, including repeated headings and nested details.
 function details(container){
  const found=new Map(), counts=new Map(), parents=new Map();
  for(const el of container.querySelectorAll('details')){
   const summary=el.querySelector(':scope > summary');
   const label=el.dataset.viewKey||summary?.getAttribute('aria-label')||summary?.textContent?.trim().replace(/\s*\(\d+\)\s*$/,'')||'Details';
   const parent=parents.get(el.parentElement?.closest('details'))||'';
   const base=parent+'|'+label,n=(counts.get(base)||0)+1,key=base+'#'+n;
   counts.set(base,n);parents.set(el,key);found.set(key,el);
  }
  return found;
 }
 function scrollAreas(container){
  const counts=new Map(),out=new Map();
  for(const el of container.querySelectorAll('#op-live-scroll,#op-roster-scroll,#op-wind-scroll,.op-radio-list,.dp-scroll,.op-personnel-table,.op-personnel-month,.season-table')){
   const base=(el.id||el.className)+(el.dataset.rosterKey||'');
   const n=(counts.get(base)||0)+1;counts.set(base,n);out.set(base+'#'+n,el);
  }
  return out;
 }
 function capture(container){
  return {
   details:new Map([...details(container)].map(([key,el])=>[key,el.open])),
   scrolls:new Map([...scrollAreas(container)].map(([key,el])=>[key,[el.scrollLeft,el.scrollTop]]))
  };
 }
 function restore(container,state){
  if(!state)return;
  for(const [key,el] of details(container))if(state.details.has(key))el.open=state.details.get(key);
  for(const [key,el] of scrollAreas(container))if(state.scrolls.has(key))[el.scrollLeft,el.scrollTop]=state.scrolls.get(key);
 }
 g.OperationsView={capture,restore};
})(globalThis);
