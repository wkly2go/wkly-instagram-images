import {delayAfter,halt} from './pacing.mjs';
import {classify} from './scope.mjs';
import {resultFor} from './decision.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const pass={status:200,pass:true,errors:[],traffic:{firstParty:72,denied:0}};
test('space out full asset loads and cached visits',()=>{
 assert.equal(delayAfter(pass),60000);
 assert.equal(delayAfter({...pass,traffic:{firstParty:7,denied:0}}),20000);
});
test('stop the batch on access denial or throttling',()=>{
 for(const status of [403,429]){
  assert(halt({...pass,status}));
  assert.equal(delayAfter({...pass,status}),Infinity);
  assert.deepEqual(classify({route:'translation'},{status,exception:true}).errors,['HTTP','access']);
 }
 assert(halt({...pass,traffic:{denied:1}}));
 assert(halt({...pass,errors:['rate-limit']}));
});
test('partial checks cannot pass',()=>{
 assert.equal(resultFor({flags:[]},[pass]),'unresolved');
 assert.equal(resultFor({flags:[]},[pass,{pass:false}]),'unresolved');
});
