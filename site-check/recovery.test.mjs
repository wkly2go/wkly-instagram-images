import test from 'node:test';
import assert from 'node:assert/strict';
import {targets,resultFor} from './decision.mjs';
import {origin} from './scope.mjs';
test('two clean results plus matched repair signal required',()=>{
 const row={flags:['overflow'],sourceStatus:200},ok={pass:true,status:200,guard:true},bad={pass:false},good={...ok,reflow:1};
 assert.equal(resultFor(row,[good,ok]),'confirmedRecovery');
 assert.equal(resultFor(row,[ok,good]),'confirmedRecovery');
 assert.equal(resultFor(row,[ok,ok]),'notReproduced');
 assert.equal(resultFor(row,[{...ok,imageRestored:1},ok]),'notReproduced');
 assert.equal(resultFor(row,[good,bad]),'unresolved');
 assert.equal(resultFor(row,[good]),'unresolved');
});
test('never contacts URLs outside inventory, admin, edit or sales',()=>{
 const clear={url:origin+'/',errors:[],review:[],pc:false},shop={...clear,url:origin+'/shop_view/13',errors:['navigation'],dialog:true};
 const plan=[clear,shop],pc={...clear,pc:true};
 const o=targets(plan,[clear,shop,pc],0);assert.equal(o.legacy,1);assert.equal(o.todo.length,0);assert.equal(o.missing,0);
 assert.throws(()=>targets(plan,[clear,clear],0));
 assert.throws(()=>targets(plan,[{...clear,url:origin+'/admin'}],0));
 assert.throws(()=>targets([{...clear,url:origin+'/space?bmode=write'}],[{...clear,url:origin+'/space?bmode=write'}],0));
 assert.equal(targets(plan,[{...clear,review:['clipping']}],0).todo.length,1);
 assert.equal(targets(plan,[{...clear,errors:['language']}],0).missing,2);
});
