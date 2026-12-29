import {EventEmitter} from 'node:events';
import {asset,exceptionDetails,recordFailures} from './evidence.mjs';
import {checkQueue,retryable,delayAfter,halt} from './pacing.mjs';
import {origin,classify} from './scope.mjs';
import {targets,resultFor} from './decision.mjs';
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

const clean = {status:200, pass:true, guard:true, errors:[], traffic:{firstParty:5,denied:0}};
const cases = Array.from({length:138}, (_, i) => ({
  url:origin+(i<2 ? '/POPUP-ITEMS' : '/trend?ln=ja&post='+i),
  pc:i===1, sourceStatus:200, flags:['broken-image']
}));

// No browser, real timers or network. Snapshot each save before later passes mutate the row.
async function simulate(todo, reply=()=>clean, deadline=Infinity, oversleep=0) {
  let time=0;
  const visits=[], saves=[], rows=[];
  const reason=await checkQueue(todo, (row,pass)=>{
    visits.push([row.url,row.pc,pass,time]);
    return reply(visits.length);
  }, (row,index)=>{
    rows[index]=structuredClone(row);
    saves.push([index,row.views.length]);
  }, {now:()=>time, deadline, sleep:async ms=>{time+=ms+oversleep}});
  return {reason,visits,saves,rows};
}

test('two separate sweeps retain all 138 URL/device pairs and checkpoint every visit',async()=>{
  const {reason,visits,saves,rows}=await simulate(cases);
  assert.equal(reason,'complete');
  assert.equal(visits.length,2*cases.length);
  assert.equal(saves.length,visits.length);
  for(const [i,row] of cases.entries()){
    for(const pass of [0,1]){
      const k=i+pass*cases.length;
      assert.deepEqual(visits[k].slice(0,3),[row.url,row.pc,pass]);
      assert.deepEqual(saves[k],[i,pass+1]);
    }
    assert.equal(rows[i].sourceStatus,200);
    assert.equal(rows[i].views.length,2);
  }
});

test('a short queue keeps repeat visits at least 90 seconds apart',async()=>{
  const {visits}=await simulate(cases.slice(0,2));
  assert.deepEqual(visits.map(v=>v[3]),[0,20000,90000,110000]);
});

test('deadline preserves partial rows and never starts a visit at or past the cutoff',async()=>{
  const two=cases.slice(0,2);
  const {reason,rows,visits}=await simulate(two,undefined,110000);
  assert.equal(reason,'deadline');
  assert.equal(visits.length,3);
  assert.deepEqual(rows.map(r=>r.views.length),[2,1]);
  assert.equal(resultFor(rows[1],rows[1].views),'unresolved');
  const late=await simulate(two,undefined,21000,1001);
  assert.equal(late.reason,'deadline');
  assert.equal(late.visits.length,1);
  assert.equal((await simulate(two,undefined,0)).visits.length,0);
});

function response(page,status,url,kind='image'){
  page.emit('response',{status:()=>status,url:()=>url,request:()=>({resourceType:()=>kind})});
}

for(const status of [403,429]){
  test('HTTP '+status+' on a document or first-party asset stops either pass without retry',async()=>{
    const resource={...clean,missing:0,exception:true};
    const page=new EventEmitter();
    recordFailures(page,resource);
    response(page,status,origin+'/js/main.js?token=private','script');
    assert.equal(resource.deniedResource,true);
    assert.equal(!!resource.limit,status===429);
    for(const view of [{...clean,status,exception:true},resource]){
      assert.equal(retryable(view),false);
      assert.equal(resultFor(cases[0],[clean,view]),'unresolved');
      for(const stopAt of [1,3]){
        const {reason,visits,saves,rows}=await simulate(cases.slice(0,2),n=>n===stopAt?view:clean);
        assert.equal(reason,'denied');
        assert.equal(visits.length,stopAt);
        assert.equal(saves.length,stopAt);
        assert.deepEqual(rows[0].views.at(-1),view);
      }
    }
  });
}

test('redacted evidence is bounded without losing late denial signals',()=>{
  const page=new EventEmitter(), result={script:0,missing:0};
  recordFailures(page,result);
  const url=origin+'/js/main.js?token=private#private';
  const error={name:'TypeError',message:'private',stack:'TypeError: private\n    at fn ('+url+':12:7)'};
  for(let i=0;i<10;i++){
    page.emit('pageerror',error);
    response(page,404,'https://cdn.imweb.me/upload/example.jpg?key=private');
  }
  response(page,429,origin+'/css/site.css?session=private','stylesheet');
  assert.equal(result.script,10);
  assert.equal(result.missing,11);
  assert.equal(result.exceptions.length,5);
  assert.equal(result.resources.length,8);
  assert.equal(result.deniedResource,true);
  assert.equal(result.limit,true);
  assert.deepEqual(result.exceptions[0],{type:'TypeError',source:new URL(origin).hostname+'/js/main.js',line:12,column:7});
  assert.deepEqual(result.resources[0],{status:404,kind:'image',source:'cdn.imweb.me/upload/example.jpg'});
  assert.doesNotMatch(JSON.stringify(result),/private/);
  assert.deepEqual(exceptionDetails({name:'private',stack:'private'}),{type:'Other'});
  assert.equal(asset('https://cdn.imweb.me.example.org/upload/private'),'external');
  assert.equal(asset(origin+'/account/private?key=private'),new URL(origin).hostname);
  const service='https://qtfxdqvrqtwuswjriosj.supabase.co/functions/v1/wkly-static?n=';
  assert.equal(asset(service+'module-1&token=private'),'wkly-static/module-1');
  assert.equal(asset(service+'private%2Fkey'),'wkly-static');
});

test('historical HTTP failures cannot prove a translation repair even if both sessions pass',async()=>{
  const url=origin+'/trend?ln=ja&post=1';
  const restored={...clean,translationRestored:1};
  for(const status of [403,404,429]){
    const errors=['HTTP','navigation','language'];
    const {todo}=targets([{url}],[{url,pc:false,status,errors,review:[]}],0);
    const {rows:[row]}=await simulate(todo,()=>restored);
    assert.deepEqual(row.flags,errors);
    assert.equal(row.sourceStatus,status);
    assert.equal(resultFor(row,row.views),'notReproduced');
  }
  for(const sourceStatus of [403,undefined]){
    assert.equal(resultFor({flags:['language'],sourceStatus},[clean,restored]),'notReproduced');
  }
  const actual={flags:['language'],sourceStatus:200};
  assert.equal(resultFor(actual,[clean,restored]),'confirmedRecovery');
  assert.equal(resultFor(actual,[clean,{...restored,guard:false}]),'unresolved');
});

test('no inferred translation or navigation errors from unavailable document dependencies',async()=>{
  assert.deepEqual(classify({route:'translation'},{status:200,exception:true,deniedResource:true}).errors,['access-denied']);
  assert.deepEqual(classify({route:'post'},{status:200,traffic:{denied:1}}).errors,['access-denied']);
  assert.equal(retryable({status:404,exception:true}),false);
  assert.equal(retryable({status:503,exception:true}),true);
  assert.equal(retryable({status:0,exception:true}),true);
});
test('duplicate passes and invalid recovery readings are not proof',()=>{
  const row=cases[0], one={...clean,session:1},two={...clean,session:2,imageRestored:1};
  assert.equal(resultFor(row,[one,two]),'confirmedRecovery');
  assert.equal(resultFor(row,[two,two]),'unresolved');
  for(const imageRestored of [0,-1,1.1,'1','true',true,Infinity]){
    assert.equal(resultFor(row,[one,{...two,imageRestored}]),'notReproduced');
  }
});
