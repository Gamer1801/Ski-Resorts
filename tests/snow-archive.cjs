const assert=require('node:assert/strict');const R=require('../js/operations-season-report.js');
assert.equal(R.archiveSnow({weather:{snow:50}}),null);
const r=R.archiveSnow({weatherSamples:[{snowReport:{status:'current',snow:99}},{snowReport:{status:'stale',snow:0,valleySnow:20,fresh:0},snow:42,valleySnow:null,snowOverride:{snow:true}}]});
assert.equal(r.status,'stale');assert.equal(r.snow,0);assert.equal(r.fresh,0);assert.equal(r.usedSnow,42);assert.equal(r.usedValley,null);assert.equal(r.manualSnow,true);assert.equal(r.manualValley,false);
assert.equal(R.archiveSnow({weather:{snowReport:{status:'unavailable'}}}).snow,null);console.log('snow archive OK');
