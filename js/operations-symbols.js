(function(g){
 'use strict';
 // Small local interface symbols. All labels remain visible and readable without icons.
 const shapes={
  overview:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  lift:'<path d="M2 5 22 2M12 4v4M7 8h10l3 5v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5l3-5Z"/><path d="M5 13h14M12 9v4"/>',
  piste:'<path d="m3 20 8-14 3 5 2-3 5 12H3Z"/><path d="m8 11 3 2 2-2M5 19l11-3"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5"/>',
  person:'<circle cx="12" cy="7" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
  radio:'<rect x="7" y="6" width="10" height="15" rx="2"/><path d="M10 6V2M14 6V4M10 10h4M10 14h4M10 17h4M3 8a6 6 0 0 0 0 8M21 8a6 6 0 0 1 0 8"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h1m6 0h1m-8 4h1m6 0h1"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  refresh:'<path d="M20 6v5h-5M4 18v-5h5M4.6 9a8 8 0 0 1 14-4L20 11M20 15a8 8 0 0 1-14 4L4 13"/>',
  weather:'<circle cx="8" cy="7" r="3"/><path d="M8 1v2M2 7H0m16-6-3 3m-9 7-2 2M7 20h12a3.5 3.5 0 0 0 0-7h-1a5 5 0 0 0-9.5 1H7a3 3 0 0 0 0 6Z"/>',
  wind:'<path d="M3 8h14a3 3 0 1 0-3-3M3 12h17M3 16h10a3 3 0 1 1-3 3"/>',
  snow:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M5 6l1 4-4 1M19 18l-1-4 4-1M2 13l4 1-1 4M22 11l-4-1 1-4"/>',
  moon:'<path d="M20.5 15.5A9 9 0 0 1 8.5 3.5a9 9 0 1 0 12 12Z"/><path d="M16 3v4M14 5h4"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  tool:'<path d="M14 6a5 5 0 0 0-6 6L3 17a2.8 2.8 0 0 0 4 4l5-5a5 5 0 0 0 6-6l-3 3-4-4 3-3Z"/>',
  garage:'<path d="m2 9 10-6 10 6v12H2V9Z"/><path d="M6 21V10h12v11M6 14h12M6 17h12"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  alert:'<path d="M10.3 4.5a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3l8-14Z"/><path d="M12 9v4m0 4h.01"/>',
  stop:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 3 2 2-1 4 3 3 3-1 2 3 4-1 1-3 3-1 1-4-3-2 1-3-3-3-3 1-3-2Z"/>',
  archive:'<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v12h14V8M9 12h6"/>',
  chart:'<path d="M4 3v17h17M8 16v-5m5 5V7m5 9V4"/>',
  clipboard:'<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6m-6 4h6"/>',
  coffee:'<path d="M5 6h12v7a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V6Zm12 2h2a3 3 0 0 1 0 6h-2M3 21h17M8 2v2m5-2v2"/>',
  medical:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M9 5V3h6v2m-3 4v7m-3-3.5h6"/>',
  travel:'<path d="m3 17 5-5 4 3 7-8m-5 0h5v5M3 5v14h18"/>',
  edit:'<path d="m4 16 11-11 4 4L8 20H4v-4Zm9-9 4 4"/>',
  arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>'
 };
 const groupMap={'Betriebsübersicht':'overview','Seilbahnen':'lift','Pisten & Schnee':'piste','Personal':'people','Wetter & Gäste':'weather','Auswertungen':'chart','Einstellungen':'settings'};
 const pageMap={'Übersicht':'overview','Funkbuch':'radio','Empfehlungen':'alert','Meldungen':'clipboard','Anlagenablauf':'lift','Personalvorplanung':'calendar','Tagesplan':'clock','Abendbetrieb':'moon','Pistenübersicht':'piste','Pisten- und Rettungsdienst':'medical','Schneeräumung':'snow','Personal live':'people','Stationsbesetzung live':'people','Personalübersicht':'people','Dienstplan':'calendar','Einsatzplanung':'clipboard','Mittagsablöse':'coffee','Abwesenheiten':'medical','Urlaubskonten':'sun','Personalverwaltung':'person','Stammbesetzung':'people','Wetter':'weather','Nachfrage & Gäste':'chart','Archiv':'archive','Saisonbericht':'chart','Einstellungen':'settings','Saisonverwaltung':'calendar','Anlagenprofile':'tool','Anlagenprioritäten':'clipboard','Betriebsregeln':'clipboard','Testmodus':'check'};
 const phaseMap={snowWork:'snow',night:'moon',off:'stop',weather:'wind',weatherGaraged:'garage',endWaiting:'alert',weatherHome:'wind',check:'alert',fault:'tool',preparation:'tool',accessRide:'lift',accessWait:'clock',waitTravel:'clock',waiting:'clock',awaiting:'clock',travel:'travel',loading:'garage',staffRide:'lift',ready:'check',operation:'lift',eveningReady:'moon',evening:'moon',clearing:'people',garage:'garage',shutdown:'tool',garaged:'garage',finished:'check',duty:'person',station:'person',reserve:'people',training:'person',relief:'people',pause:'coffee',free:'moon',home:'check',vacation:'sun',sick:'medical',recall:'alert',patrol:'piste',rescue:'medical',secure:'alert',control:'piste',support:'tool'};
 function icon(key){return '<svg class="op-symbol" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+(shapes[key]||shapes.overview)+'</svg>';}
 const group=n=>icon(groupMap[n]||'overview'),page=n=>icon(pageMap[n]||'overview'),phase=p=>icon(phaseMap[p]||'person');
 const event=e=>icon(e.kind==='fault'?'tool':e.kind==='warning'?'alert':e.kind==='manual'?'radio':e.kind==='summary'?'people':phaseMap[e.phase]||'radio');
 g.OperationsSymbols={icon,group,page,phase,event};
 if(typeof module!=='undefined')module.exports=g.OperationsSymbols;
})(globalThis);
