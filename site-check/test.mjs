import test from 'node:test';
import assert from 'node:assert/strict';
import {work,origin,classify,revision} from './scope.mjs';
const list=[{url:origin+'/',updated:''},{url:origin+'/space',updated:''},...Array.from({length:103},(_,i)=>({url:origin+'/schedule/?bmode=view&idx='+i,updated:'2026-12-01'}))];
test('snapshot assigned exactly once, plus separate PC checks',()=>{
 const s=Array.from({length:24},(_,part)=>work(list,part,'full')).flat();
 assert.equal(s.filter(r=>r.pc).length,2);
 assert.deepEqual(s.filter(r=>!r.pc).map(r=>r.url).sort(),list.map(r=>r.url).sort());
});
test('only successful and unchanged posts can be skipped',()=>{
 const state={[list[2].url]:{updated:'2026-12-01',revision,passed:true},[list[8].url]:{updated:'2026-12-01',revision,passed:false}};
 assert.deepEqual(work(list,0,'daily',state).filter(r=>r.skip).map(r=>r.url),[list[2].url]);
 assert(!work(list,0,'full',state).some(r=>r.skip));
 assert(!work(list.map(r=>({...r,updated:'2026-12-02'})),0,'daily',state).some(r=>r.skip));
});
test('limit destination and flag blank results',()=>{
 assert.throws(()=>work([{url:'https://example.org/'}],0,'daily'));
 assert.throws(()=>work([{url:origin+'/admin'}],0,'daily'));
 assert.deepEqual(classify({route:'post'},{status:200,text:2,overflow:5,patch:true}).errors,['empty','overflow','article']);
});

test('a page checked before this release must be visited again',()=>{
 const state={[list[2].url]:{updated:list[2].updated,passed:true}};
 assert(!work(list,0,'daily',state).some(r=>r.skip));
});
test('check rollout and desktop controls on accessible pages',()=>{
 const mobile={route:'main',pc:false},pc={...mobile,pc:true};
 const ok={status:200,text:200,patch:true,selects:3};
 assert.deepEqual(classify(mobile,ok).errors,[]);
 assert.deepEqual(classify(pc,{...ok,selects:0}).errors,[]);
 assert.deepEqual(classify(mobile,{...ok,patch:false}).errors,['mobile-release']);
 assert.deepEqual(classify(pc,ok).errors,['desktop-controls']);
 assert.deepEqual(classify(pc,{...ok,selects:0,toggles:1}).errors,['desktop-controls']);
 assert.deepEqual(classify(mobile,{...ok,patch:false,gated:true}).errors,['access']);
});

test('include legacy landing and product pages, with one PC check per main template',()=>{
 const routes=['/report','/main','/shop_view/13'].map(path=>({url:origin+path,updated:''}));
 const queue=Array.from({length:24},(_,i)=>work(routes,i,'full')).flat();
 assert.equal(queue.filter(r=>!r.pc).length,3);
 assert.equal(queue.filter(r=>r.pc).length,1);
 assert.throws(()=>work([{url:origin+'/shop_view/order'}],0,'full'));
});
