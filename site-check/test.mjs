import test from 'node:test';
import assert from 'node:assert/strict';
import {work,origin,classify} from './scope.mjs';
const list=[{url:origin+'/',updated:''},{url:origin+'/space',updated:''},...Array.from({length:103},(_,i)=>({url:origin+'/schedule/?bmode=view&idx='+i,updated:'2026-12-01'}))];
test('snapshot assigned exactly once, plus separate PC checks',()=>{
 const s=Array.from({length:6},(_,part)=>work(list,part,'full')).flat();
 assert.equal(s.filter(r=>r.pc).length,2);
 assert.deepEqual(s.filter(r=>!r.pc).map(r=>r.url).sort(),list.map(r=>r.url).sort());
});
test('only successful and unchanged posts can be skipped',()=>{
 const state={[list[2].url]:{updated:'2026-12-01',passed:true},[list[8].url]:{updated:'2026-12-01',passed:false}};
 assert.deepEqual(work(list,0,'daily',state).filter(r=>r.skip).map(r=>r.url),[list[2].url]);
 assert(!work(list,0,'full',state).some(r=>r.skip));
 assert(!work(list.map(r=>({...r,updated:'2026-12-02'})),0,'daily',state).some(r=>r.skip));
});
test('limit destination and flag blank results',()=>{
 assert.throws(()=>work([{url:'https://example.org/'}],0,'daily'));
 assert.throws(()=>work([{url:origin+'/admin'}],0,'daily'));
 assert.deepEqual(classify({route:'post'},{status:200,text:2,overflow:5}).errors,['empty','overflow','article']);
});
