import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {sitePackage,onRequest,previewEstimate} from '../functions/api/visitor-work.ts'
import {visitorLens} from '../src/planner/visitorLens.ts'
import {inside} from '../src/planner/geometry.ts'
import {floors} from '../src/planner/venues.ts'
import {editions} from '../src/planner/editions.ts'
const sandbox=vm.createContext({structuredClone})
const read=f=>readFileSync(new URL('../portal/'+f+'.js',import.meta.url),'utf8')
for (const file of ['engine','archive','catalog','visitor-core','market'])vm.runInContext(read(file),sandbox)
const t=read('studio')
vm.runInContext(t.slice(t.indexOf('const fiction='),t.indexOf('];',t.indexOf('const fiction='))+2),sandbox)
const {catalog,E,topics,market}=vm.runInContext('({catalog:createWklyInventory(WK_ARCHIVE,WKDesign.models),E:WKDesign,topics:fiction,market:WKMarket})',sandbox)
for (const {post,w,d,h,title:name} of editions){
 const row=catalog.byPost.get(post)
 if(row)row.m={...row.m,w,d,h,name}
}
const make=()=>sandbox.createVisitorPlanner({engine:E,catalog,topics})
const asOf='2026-12-20'
function verifySheets(q){
 let pieces=0
 for(const list of Object.values(q.sheets))for(const parts of list)for(const p of parts){
   pieces++
   assert.ok(p.w>0&&p.h>0&&p.x>=0&&p.y>=0&&p.x+p.w<=1220&&p.y+p.h<=2440)
   for(const t of parts)if(t!==p)
     assert.ok(t.x+t.w+3<=p.x||p.x+p.w+3<=t.x||t.y+t.h+3<=p.y||p.y+p.h+3<=t.y)
 }
 assert.equal(pieces,q.items.flatMap(i=>i.parts).length)
}
test('independent quantity and price check for the three-item proposal',()=>{
 const q=market.calculate(make().start('experience').rows,{asOf})
 verifySheets(q)
 assert.equal(q.units,3)
 assert.equal(q.subtotal,19500*7+9700*4+14000*5.06)
 assert.equal(q.total,270754)
 assert.equal(q.lines.length,3)
 assert.match(market.csv(q),/270754/)
 assert.match(market.csv(q),/재단 X/)
 assert.ok(q.pending.some(x=>x.includes('촬영 장비')))
})
test('each reference model and type fits sheet stock or lists exclusions',()=>{
 const samples=new Set()
 for (const {m,tag,post} of catalog.rows) {
   const key=JSON.stringify([tag,m.k,m.w,m.d,m.h])
   if(samples.has(key))continue
   samples.add(key)
   const q=market.calculate([{...m,postId:post,tag}],{asOf})
   verifySheets(q)
   assert.ok(q.lines.length||q.pending.length)
   assert.ok(!q.lines.length||Number.isSafeInteger(q.total)&&q.total>0)
 }
 assert.equal(editions.filter(e=>catalog.byPost.has(e.post)).length,80)
})
test('do not quote unpriced rail or outdoor units as indoor millwork',()=>{
 for(const i of [{k:'rail'},{k:'sign',tag:'옥외광고'},{k:'photo',tag:'외부파사드'}]){
   const q=market.calculate([{w:1400,d:450,h:1950,...i}],{asOf})
   assert.equal(q.lines.length,0)
   assert.ok(q.pending.length)
   assert.match(market.csv(q),/미산정/)
 }
})
test('unknown, stale and unit-mismatched prices fail closed',()=>{
 const rows=make().start('experience').rows
 const q=market.calculate(rows,{asOf:'2030-01-01'})
 assert.equal(q.lines.length,0)
 const book=structuredClone(market.rates)
 book.m9.unit='㎡';book.m18.date='2027-02-01';book.print.rate=0
 const b=market.calculate(rows,{asOf,book})
 assert.equal(b.lines.length,0)
 assert.throws(()=>market.calculate([{k:'sign',w:NaN,d:300,h:1000}]))
})
test('pricing follows removal, floor-specific model resizing and undo',()=>{
 const p=make(),starter=p.start('experience')
 const summary=()=>market.calculate(p.read().rows,{asOf})
 const before=summary()
 assert.ok(!starter.rows[2].resized)
 assert.ok(p.changeFloor('d1').rows[2].resized)
 assert.ok(summary().items[2].h<before.items[2].h)
 p.undo()
 assert.equal(summary().total,before.total)
 p.remove(starter.rows[2].id)
 assert.ok(summary().total<before.total)
 p.undo();assert.equal(summary().total,before.total)
})
for(const {key} of topics)for(const floor of floors.filter(f=>['a1','a2','d1'].includes(f.id))){
 test(key+' '+floor.id+' standing view, quantity and collision validation',()=>{
   const rows=make().start(key,floor.id).rows
   const {eye:[x,y,z]}=visitorLens(floor,rows)
   const p=[x*1000,z*1000]
   assert.ok(inside(floor.outline,p)&&y*1000<floor.ceiling)
   assert.ok(!floor.blocks.some(b=>b.type!=='access'&&inside(b.poly,p)))
   for(const i of rows)assert.equal(E.check(E.floors.find(f=>f.id===floor.id),i,rows),'')
   verifySheets(market.calculate(rows,{asOf}))
 })
}

const profile={effective:'2026-12-11',expires:'2027-03-11',capacity:3,floors:['a1','a2'],installation:101211,dismantling:34567}
test('settled installation and dismantling count once per comparable job, no extra workshop or wage tax',()=>{
 const work=sitePackage(JSON.stringify(profile),3,'a1',asOf)
 assert.deepEqual(work,{amount:135778,asOf:profile.effective})
 const rows=make().start('experience').rows
 const q=market.calculate(rows,{work,asOf})
 assert.equal(q.total,270754+135778)
 assert.equal(q.vat,24614)
 assert.equal(q.lines.length,4)
 assert.ok(q.pending.includes('공장 제작 목공 노임'))
 assert.doesNotMatch(market.csv(q),/101211|34567/)
 assert.equal(market.calculate([...rows,{...rows[0],tag:'옥외광고'}],{work,asOf}).work,null)
 assert.equal(market.calculate(rows,{work:{...work,amount:-1},asOf}).work,null)
 assert.equal(market.calculate(rows,{work:{...work,asOf:'2026-01-01'},asOf}).work,null)
})
test('unknown room, oversized project, missing or expired actuals must not receive a default rate',async()=>{
 const raw=JSON.stringify(profile)
 for(const units of [NaN,-1,0,0.5,4,37])assert.equal(sitePackage(raw,units,'a1',asOf),null)
 for(const floor of ['d1','other',''])assert.equal(sitePackage(raw,1,floor,asOf),null)
 for(const date of ['2026-12-10','2027-03-12','bad'])assert.equal(sitePackage(raw,1,'a2',date),null)
 for(const invalid of [undefined,'{','null',...[
  {installation:0},{dismantling:null},{effective:'2026-11-31'},{expires:'2026-12-17'},{floors:'a1'},{capacity:-1}
 ].map(p=>JSON.stringify({...profile,...p}))])assert.equal(sitePackage(invalid,1,'a1',asOf),null)
 const res=await onRequest({request:new Request('https://planner.test/api/visitor-work?units=2&floor=a1'),env:{}})
 assert.equal(res.headers.get('cache-control'),'no-store')
 assert.equal(await res.json(),null)
})
test('combined estimate uses on-site labour equivalents and freight exactly once, with only a date range public',async()=>{
 const prices=Object.fromEntries(['wood','paint','transport','installation','dismantling'].map((key,i)=>[key,{amount:50000+i*100,asOf:i?'2026-12-01':'2026-07-01'}]))
 const raw={version:2,checked:asOf,capacity:3,floors:['a1','a2'],prices}
 const get=(override={})=>sitePackage(JSON.stringify({...raw,...override}),3,'a1',asOf)
 const work=get()
 assert.deepEqual(work,{scope:'indoor-basic',asOf:'2026-12-01',oldest:'2026-07-01',amount:251000})
 const q=market.calculate(make().start('experience').rows,{work,asOf})
 assert.equal(q.total,270754+251000)
 assert.equal(q.vat,24614)
 assert.ok(q.full)
 assert.match(market.csv(q),/왕복 운송 1식/)
 assert.doesNotMatch(market.csv(q),/50100|50300|50400|공장 제작 목공 노임/)
 assert.ok(q.pending.some(s=>s.includes('도료')))
 for(const bad of [{version:3},{checked:'2026-12-17'},{checked:'2026-12-21'},{capacity:4},{prices:{...prices,paint:null}},
   {prices:{...prices,wood:{...prices.wood,asOf:'2025-12-19'}}},
   {prices:{...prices,installation:{...prices.installation,asOf:'2026-08-01'}}},
   {prices:{...prices,transport:{...prices.transport,amount:0}}}])assert.equal(get(bad),null)
 const request=new Request('https://planner.test/api/visitor-work?units=3&floor=a1')
 const current=new Date(Date.now()+32400000).toISOString().slice(0,10)
 for(const p of Object.values(prices))p.asOf=current
 const env={VISITOR_RATES:{get:async key=>key==='visitor-prices-v2'?JSON.stringify({...raw,checked:current}):null}}
 assert.deepEqual(await (await onRequest({request,env})).json(),{amount:251000,scope:'indoor-basic',asOf:current,oldest:current})
 env.VISITOR_RATES.get=async()=>{throw Error('offline')}
 assert.equal(await (await onRequest({request,env})).json(),null)
})
test('intranet preview filters server responses, rejects stale data, no production access',async()=>{
 const snap=async()=>new Response(null,{status:404})
 assert.equal((await previewEstimate(3,'a1',asOf,snap)).source,'snapshot')
 assert.equal(await previewEstimate(3,'a1','2026-12-23',snap),null)
 const doc={amount:320100,oldest:'2026-08-30',asOf:'2026-12-18',checked:asOf}
 const post=async fields=>Response.json({...doc,...fields})
 const updated=await previewEstimate(3,'a1',asOf,()=>post({privateRate:50000}))
 assert.deepEqual(updated,{...doc,scope:'indoor-basic',source:'server'})
 for(const bad of [{oldest:'2025-12-01'},{checked:'2026-12-16'},{checked:'2026-12-21'},{amount:'55'},{amount:-1}]){
  assert.equal(await previewEstimate(3,'a1',asOf,()=>post(bad)),null)
 }
 assert.equal(await previewEstimate(3,'a1',asOf,async()=>{throw Error('timeout')}),null)
 for(const [n,f] of [[4,'a1'],[3,'d1'],[1,'other']])assert.equal(await previewEstimate(n,f,asOf,()=>post({})),null)
 assert.equal(await (await onRequest({request:new Request('https://wkly-erp.pages.dev/api/visitor-work?floor=a1&units=1'),env:{}})).json(),null)
})
