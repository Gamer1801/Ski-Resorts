const assert=require('node:assert/strict');
const {technicalStatistics}=require('../js/operations-season-report.js');
const season={start:'2026-12-01',end:'2026-12-04',periods:[{start:'2026-12-01',end:'2026-12-04',type:'main'}]};
const rows=['2026-12-01','2026-12-02'].map(day=>({day,report:{schedule:[{id:'a',regular:{start:510,end:990,source:'Datenbank'}}]}}));
const fault={item_id:'a',reason:'Antrieb',started_at:'2026-12-01T14:00:00Z',ended_at:'2026-12-02T09:00:00Z'};
const run=(r,f=fault,now='2026-12-03T12:00Z')=>technicalStatistics(season,r,[f],[{id:'a',name:'Lift'}],new Date(now));
assert.equal(run(rows).minutes,1140);assert.equal(run(rows).outage,180);assert.equal(run(rows).missing,0);assert.equal(run(rows.slice(0,1)).missing,1);assert.equal(run(rows.slice(0,1)).outage,90);assert.equal(run(rows,{...fault,ended_at:null},'2026-12-02T08:00Z').outage,120);assert.equal(run(rows,{...fault,started_at:'2026-11-30T00:00Z'}).minutes,2040);assert.equal(run(rows,{...fault,started_at:'2026-12-05T00:00Z'}).count,0);
console.log('Technische Ausfallstatistik OK');
