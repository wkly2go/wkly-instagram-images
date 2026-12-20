import {inflateSync} from 'node:zlib'
import {cases} from '../src/planner/archive.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {check,findSpot,footprint,item,summary,type Room} from '../src/planner/geometry.ts'
import {floors,models,sample,validRoom} from '../src/planner/venues.ts'
import {manifest,workspace} from '../src/planner/service.ts'
import {arrangement,editorial,parseStart,stories,transfer} from '../src/planner/brief.ts'
import {restore,roomProject} from '../src/planner/client.ts'

import {facades,facade} from '../src/planner/places.ts'
const data=workspace()
const [a,b,d]=floors
test('visitor catalog links 28 venues, calibrated and estimated plans and 9 cases',()=>{
 assert.equal(data.floors.length,61)
 assert.equal(data.library.length,9+cases.length)
 assert.doesNotMatch(JSON.stringify(data),/supabase|auth|staff/)
 assert.equal(new Set(floors.map(f=>f.post)).size,28)
 assert.deepEqual(floors.slice(0,3).map(f=>[f.venue,f.name,f.ref]),[['메종앨리','1층',9765],['메종앨리','2층',8971],['덴3355','1층',14600]])
 for(const f of floors){assert.match(f.image!,/^[0-9a-f]{13}$/);assert.ok(f.outline.length>=4)}
 for(const m of models){assert.match(m.img,/^[0-9a-f]{13}$/);assert.ok(m.brand)}
 assert.equal(new Set(models.map(m=>m.post)).size,9)
 assert.equal(data.features.three,true)
 assert.equal(data.features.export,true)
})
test('photo catalog covers all current case posts and every referenced field decodes',async()=>{
 assert.ok(cases.length>=2961)
 assert.equal(new Set(cases.map(m=>m.k)).size,cases.length)
 assert.equal(new Set(cases.map(m=>m.group)).size,8)
 assert.ok(new Set(cases.map(m=>m.photo)).size>=2960)
 const chunks=new Map<number,Record<string,string>>()
 for(const m of cases){
   assert.ok(m.brand&&m.group&&m.aspect>0)
   assert.match(m.photo,/^https:\/\/cdn\.imweb\.me\/(?:upload|thumbnail)\/[A-Za-z0-9]+\/[A-Za-z0-9_-]+\.(?:jpg|png|jpeg|webp)$/i)
   assert.equal(m.k,'case-'+m.post)
   if(!chunks.has(m.part)){
     const file=await import('./../src/planner/surface'+String(m.part).padStart(2,'0')+'.ts')
     chunks.set(m.part,file.default)
   }
   const bytes=inflateSync(Buffer.from(chunks.get(m.part)![m.post],'base64'))
   assert.equal(bytes.length,56**2+128**2/8)
   for(let y=0;y<56;y++){
     let depth=0
     for(let x=0;x<56;x++){
       depth=(depth+bytes[y*56+x])&255
       if(depth>95)assert.fail('invalid depth at '+m.post)
     }
   }
   if(m.box){
     const [x,y,r,b]=m.box
     assert.ok(x>=0&&y>=0&&r<=128&&b<=128&&r>x&&b>y)
     assert.ok(bytes.subarray(3136).some(Boolean))
   }
   assert.ok([m.w,m.d,m.h].every(n=>n>=100&&n<=6000))
 }
})
test('photo choices survive storage, transfer and schedules and reject invalid edits',()=>{
 const [source]=arrangement(data,a,[cases[0].k])
 const row={...source,round:true,crop:[8,6,110,109] as [number,number,number,number],relief:45,plain:false}
 const project=editorial(data,stories[0],a,[row])
 const restored=restore(JSON.stringify(project),data)!
 assert.deepEqual(restored.project.blocks[a.id],[row])
 const copied=transfer(data,d,[row])[0]
 assert.equal(copied.k,source.k);assert.deepEqual(copied.crop,row.crop)
 assert.equal(manifest(data,[{id:d.id,items:[copied]}])[0].quantities[0].post,cases[0].post)
 assert.equal(summary([row,{...row,plain:true},{...row,round:false},row],data.library).length,3)
 for(const corrupt of [{crop:[4,3,3,5]},{relief:101},{plain:'yes'},{round:{}},{k:'case-0'}]){
   const modified={...project,blocks:{[a.id]:[{...row,...corrupt}]}}
   assert.equal(restore(JSON.stringify(modified),data),null)
 }
})
test('demo layouts and each furniture type fit',()=>{
 for(const f of floors){
   const rows=sample(f)
   for(const i of rows)assert.equal(check(f,i,rows),'',f.id+' '+i.k)
   for(const m of models){
    const added=findSpot(f,item(m,'new',f.width*f.scale/2,f.height*f.scale/2),rows)
    assert.ok(added)
    assert.equal(check(f,added,rows),'')
   }
   if(rows.length)assert.equal(manifest(data,[{id:f.id,items:rows}])[0].quantities.length,rows.length)
 }
})
test('constraints include blocked doors, columns, height and item collisions',()=>{
 const rows=sample(a),sign=rows[0]
 assert.match(check(a,{...sign,x:10240,y:8900},[]),/출입구/)
 assert.match(check(a,{...sign,x:7490,y:9160},[]),/기둥/)
 assert.match(check(a,{...sign,x:9100,y:3600},[]),/계단/)
 assert.match(check(a,{...sign,id:'other'},rows),/겹침/)
 assert.match(check(a,{...sign,h:3000},rows),/층고/)
 assert.deepEqual(footprint({...sign,w:1000,d:200,x:1200,y:1700,angle:90})[0].map(Math.round),[1300,1200])
})
test('new drafts and movement go through local PDF validation',()=>{
 for(const s of stories){
  const f=floors.find(x=>x.id===s.floor)!
  const seed=arrangement(data,f,s.steps.map(t=>t[0]))
  seed[0]={...seed[0],x:seed[0].x+10}
  const p=editorial(data,s,f,seed)
  assert.deepEqual(restore(JSON.stringify(p),data)?.project,p)
  assert.equal(manifest(data,[{id:f.id,items:p.blocks[f.id]}])[0].quantities.length,3)
 }
})
test('export rejects unsupported items, mismatched venues or malformed dimensions',()=>{
 const list=sample(a),row={id:a.id,items:list}
 assert.equal(manifest(data,[row,{id:b.id,items:sample(b)}]).length,2)
 assert.throws(()=>manifest(data,[row,{id:d.id,items:sample(d)}]))
 for(const items of [[],[list[0],list[0]],[{...list[0],mat:10}],[{...list[0],w:-100}],[{...list[0],x:NaN}],Array(37).fill(list[0])])assert.throws(()=>manifest(data,[{id:a.id,items}]))
 assert.equal(restore('{}',data),null)
})
test('venue comparison and mixed references do not mutate the initial draft',()=>{
 const items=arrangement(data,a,[...models.map(m=>m.k),'desk','shelf'])
 const copy=transfer(data,d,items)
 assert.deepEqual(summary(copy,models),summary(items,models))
 assert.equal(manifest(data,[{id:d.id,items:copy}])[0].quantities.length,9)
 const q=parseStart('#pick?topic=goods&floor=a2&items=desk,unknown,photo,desk&plan=staff',data)
 assert.deepEqual(q.picks,['desk','photo','desk'])
 assert.equal(q.floor.id,'a2')
})
test('personal room dimensions survive local restore and support PDF export',()=>{
 for(const room of [[3000,3000,2000],[7200,4900,2800],[20000,20000,6000]] as Room[]){
  assert.ok(validRoom(room))
  const p=roomProject(room),ws=workspace(room)
  p.blocks.room=arrangement(ws,ws.floors[0],['desk'])
  const r=restore(JSON.stringify(p),data)!
  assert.deepEqual(r.project.room,room)
  assert.equal(r.data.floors[0].ref,room[0])
  assert.equal(manifest(r.data,[{id:'room',items:p.blocks.room}])[0].quantities.length,1)
 }
 for(const bad of [null,{},[-1,7000,2800],[3000,3000,9999],[8000,3000,2000.1]])assert.equal(validRoom(bad),false)
})
test('old projects retain their coordinate system until copied to a new draft',()=>{
 const old=workspace(undefined,true)
 const previous={floor:'a1',revision:1,title:'기존',intent:'',flow:'',blocks:old.examples}
 const raw=JSON.stringify(previous),saved=restore(raw,data)!
 assert.deepEqual(saved.project,previous)
 assert.equal(saved.data.floors[0].ref,8500)
 assert.equal(saved.data.floors[0].image,undefined)
 for(const f of data.floors.slice(0,3)){
   const rows=transfer(data,f,saved.project.blocks[f.id])
   assert.deepEqual(summary(rows,models),summary(old.examples[f.id],models))
   assert.equal(restore(JSON.stringify(editorial(data,stories[0],f,rows)),data)!.data.floors[0].ref,9765)
 }
 assert.equal(JSON.stringify(previous),raw)
 assert.equal(restore(JSON.stringify({...previous,layout:'unknown'}),data),null)
})

test('every venue has a linked image, a usable ad quad and room for a valid plan',()=>{
 assert.equal(new Set(facades.map(v=>v.post)).size,28)
 assert.equal(new Set(floors.map(f=>f.id)).size,floors.length)
 for(const f of floors){
   const v=facade(f)!
   assert.equal(v.venue,f.venue)
   assert.match(v.photo,/^[0-9a-f]{13}\.jpg$/)
   assert.match(v.inside,/^[0-9a-f]{13}\.jpg$/)
   assert.ok(v.quad.length===8&&v.quad.every(n=>n>=0&&n<=100))
   assert.ok(f.width>0&&f.height>0&&f.scale>0)
   const rows=arrangement(data,f,['sign','desk','island'])
   const plan=editorial(data,stories[0],f,rows)
   const restored=restore(JSON.stringify(plan),data)!
   assert.equal(restored.project.floor,f.id)
   assert.equal(manifest(data,[{id:f.id,items:restored.project.blocks[f.id]}])[0].quantities.length,3)
 }
})
