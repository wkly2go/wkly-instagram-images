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
 assert.equal(data.floors.filter(f=>!f.front).length,61)
 assert.equal(data.floors.length,89)
 assert.equal(data.library.length,9+cases.length)
 assert.doesNotMatch(JSON.stringify(data),/supabase|auth|staff/)
 assert.equal(new Set(floors.map(f=>f.post)).size,28)
 assert.deepEqual(floors.slice(0,3).map(f=>[f.venue,f.name,f.ref]),[['메종앨리','1층',9765],['메종앨리','2층',8971],['덴3355','1층',14600]])
 for(const f of floors){if(!f.front)assert.match(f.image!,/^[0-9a-f]{13}$/);assert.ok(f.outline.length>=4)}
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

import {newest,photoPath,processed} from '../src/planner/watch.ts'
import {field} from '../src/planner/early.ts'
test('skip notices until ordinary items, resolve the real photo, deduplicate, stop on known tail',async()=>{
 const page=(n:number,posts:number[],pin:boolean)=>posts.map(id=>
   '<a href="?bmode=view&idx='+id+'"><div>https://cdn.imweb.me/thumbnail/20261025/'+(id===2005?'10c90c8269554':'abcdef00'+id)+'.jpg</div>'+
   '<div class="title title-block"><em class="notice-block" style="display: '+(pin?'':'none')+'">공지</em><span><em>VMD</em></span>테스트 &amp; 확인<!-- --></div></a>').join('')+
   '<ul class="pagination"><li class="active"><a href="?page='+n+'">'+n+'</a></li><a href="?page='+(n+1)+'">next</a></ul>'
 const calls:string[]=[]
 const read=async(q:string)=>{
   calls.push(q)
   if(q==='bmode=view&idx=2005')return "<div class='board_txt_area fr-view'><img src=\"https://cdn.imweb.me/upload/S1234568/aabbccddee.jpg\"><table>"
   const n=Number(q.slice(5))
   return page(n,n<4?[1000+n]:[2005,2005,2004,2003,2002,2001],n<4)
 }
 const feed=await newest(new Set([1001,1002,1003,2003,2002,2001]),read)
 assert.deepEqual(calls,['page=1','page=2','page=3','page=4','bmode=view&idx=2005'])
 assert.deepEqual(feed.items.map(c=>c.post),[2005,2004])
 assert.equal(feed.items[0].img,'upload/S1234568/aabbccddee.jpg')
 assert.equal(feed.items[0].brand,'테스트 & 확인')
 assert.equal(feed.incomplete,false)
 await assert.rejects(newest(new Set(),async()=>'<h1>not a listing</h1>'))
 for(const path of ['https://invalid.test/image.jpg','thumbnail/20261025/../abc.jpg','thumbnail/20261025/10c90c8269554.png'])assert.equal(photoPath(path),false)
})
test('immediate profile matches the shared format and rejects unsafe bounds',()=>{
 const z=new Uint8Array(128*128),mask=new Uint8Array(z.length)
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){
   z[y*128+x]=x*2
   if(x>=15&&x<85&&y>=10&&y<100)mask[y*128+x]=255
 }
 const result=field(128,128,mask,z)
 assert.equal(result.out.length,5184)
 assert.deepEqual(result.box,[15,10,85,100])
 assert.equal(result.out[3136+40*16+4],255)
 const base={post:8911111,img:'thumbnail/20261025/aabbccddee.jpg',group:'VMD',brand:'Test',aspect:.75,box:result.box,encoded:'eJw='}
 assert.ok(processed(base))
 for(const invalid of [{box:[0,0,129,64]},{img:'file:///test'},{encoded:'!'}])assert.ok(!processed({...base,...invalid}))
})

import {scenePair,trialProject} from '../src/planner/trialKit.ts'
import {grounds,projectPoint,street,yards} from '../src/planner/grounds.ts'
import {fronts} from '../src/planner/frontage.ts'
test('photo projections, entries and mixed proposals work at each venue',()=>{
 assert.equal(yards.length,28)
 assert.equal(yards.filter(street).length,26)
 assert.equal(floors.filter(f=>f.openAir&&!f.front).length,5)
 for(const y of yards){
   const {inside,out,indoors,outside}=scenePair(data,y.post)
   assert.equal(out.id,y.id)
   assert.equal(y.ceiling,0)
   assert.equal(outside.length,4)
   assert.equal(indoors.length,3)
   const [, , , ,q,field]=fronts[y.post]
   if(q.length){
     assert.equal(atob(field).length,48*36/2)
     for(const [j,[u,v]] of [[0,0],[1,0],[1,1],[0,1]].entries()){
       const [x,z]=projectPoint(q,u,v)
       assert.ok(Math.abs(x*100-q[2*j])<.0001&&Math.abs(z*100-q[2*j+1])<.0001)
     }
   }else assert.equal(field,'')
   const row={...outside[0],x:y.entry[0],y:y.entry[1]+1500}
   assert.match(check(y,row,[]),/진입 통로/)
   const pack=manifest(data,[{id:y.id,items:outside},{id:inside.id,items:indoors}])
   assert.equal(pack.length,2)
 }
})
test('edited outdoor dimensions survive a reload with interior items intact',()=>{
 const p=trialProject(data)
 const f=floors.find(f=>f.id===p.floor)!
 const edited={...f.front!,height:7200,depth:6600}
 const text=JSON.stringify({...p,fronts:{[f.id]:edited}})
 const state=restore(text,data)!
 assert.deepEqual(state.data.floors.find(x=>x.id===f.id),grounds(f.post,edited))
 assert.deepEqual(state.project.blocks,p.blocks)
 assert.equal(restore(text.replace('7200','-1'),data),null)
 assert.equal(restore(text.replace('6600','3000'),data),null)
})

import {testProject} from '../src/planner/trialKit.ts'
import {surveys} from '../src/planner/viewIndex.ts'
import {unpack,lens,frameLayout} from '../src/planner/survey.ts'
test('every test link has an independent, valid layout and never edits the saved tour',()=>{
 const original=trialProject(data),snapshot=JSON.stringify(original)
 for(const f of data.floors){
   const draft=testProject(data,f.id)
   assert.equal(draft.floor,f.id)
   assert.ok(draft.blocks[f.id].length>0)
   for(const row of draft.blocks[f.id])assert.equal(check(f,row,draft.blocks[f.id]),'')
   const fit=frameLayout(draft.blocks[f.id])
   assert.ok(fit.radius>0&&Number.isFinite(fit.radius))
   assert.ok(restore(JSON.stringify(draft),data))
   draft.blocks[f.id].pop()
 }
 assert.equal(JSON.stringify(original),snapshot)
 assert.equal(testProject(data,'').floor,'v24-fpm1')
 assert.equal(testProject(data,'bad-key').blocks['v24-fpm1'].length,3)
})
test('venue photos have decodable geometry, valid depths and a reversible center projection',async()=>{
 const seen=new Set<string>(),chunks=new Map<number,Record<string,string>>()
 let multi=0
 for(const f of data.floors){
   const source=surveys[f.id]
   if(!source){assert.ok(f.front&&!street(f));continue}
   assert.ok(source.files.length)
   if(source.files.length>1)multi++
   if(!chunks.has(source.batch)){
     const module=await import('../src/planner/angles'+source.batch+'.ts')
     chunks.set(source.batch,module.default)
   }
   for(const [i,name] of source.files.entries()){
     seen.add(name)
     assert.match(name,/^[a-z0-9_-]+\.(jpg|png|webp|jpeg)$/i)
     const depth=unpack(inflateSync(Buffer.from(chunks.get(source.batch)![name],'base64')))
     assert.equal(depth.length,4800)
     assert.equal(Math.max(...depth),1)
     assert.equal(Math.min(...depth),0)
     for(const a of [.65,1.5]){
       const L=lens(f,i,a)
       assert.ok(L.base>L.horizon+.05&&L.near<L.far)
       for(const [u,v] of [[0,0],[1,1],[.23,.7]]){
         const [x,y,z]=L.vertex(u,v,depth[1300])
         assert.ok(z<0&&Math.abs(.5-x/(2*L.tan*a*z)-u)<1e-6)
         assert.ok(Math.abs(L.horizon+y/(2*L.tan*z)-v)<1e-6)
       }
     }
   }
 }
 assert.equal(Object.keys(surveys).length,87)
 assert.equal(seen.size,231)
 assert.equal(multi,74)
 assert.throws(()=>unpack(new Uint8Array(50)))
 assert.throws(()=>unpack(new Uint8Array(4800).fill(255)))
})

import * as T from 'three'
import {shapes,type Shape} from '../src/planner/shape.ts'
import {infer} from '../src/planner/infer.ts'
import {assembly} from '../src/planner/assembly.ts'
import {unpackField} from '../src/planner/decode.ts'
async function fieldFor(post:number){
 const m=cases.find(a=>a.post===post)!
 const packed=m.encoded||(await import('../src/planner/surface'+String(m.part).padStart(2,'0')+'.ts')).default[m.post]
 return {m,d:unpackField(inflateSync(Buffer.from(packed,'base64')))}
}
function verifySolid(g:T.Group,i:ReturnType<typeof item>){
 const box=new T.Box3().setFromObject(g,true),size=box.getSize(new T.Vector3())
 assert.ok(Math.abs(box.min.y)<1e-6)
 assert.ok(size.distanceTo(new T.Vector3(i.w,i.h,i.d).multiplyScalar(.001))<1e-5)
 g.traverse(o=>{
   if(!(o instanceof T.Mesh))return
   assert.ok(o.geometry.attributes.position.count>2)
   assert.equal(o.material.map,null)
   assert.equal(o.material.emissiveMap,null)
   o.geometry.dispose();o.material.dispose()
 })
}
test('all visitor cases resolve to non-flat geometry, grounded and in measured bounds, without image maps',async()=>{
 const stats:Record<string,number>={}
 for(const c of cases){
   const {m,d}=await fieldFor(c.post)
   const i=item(m,'part',0,0),a=infer(i,m,d)
   stats[a.shape]=(stats[a.shape]||0)+1
   verifySolid(assembly(i,a,d,['#ebe7d2','#827d74'],false),i)
 }
 console.log('Geometry coverage',stats)
})
test('shape corrections round-trip, survive transfer and remain separate in the schedule',async()=>{
 const {m,d:field}=await fieldFor(175262982)
 const [i]=arrangement(data,a,[m.k])
 for(const form of Object.keys(shapes) as Shape[]){
   const edited={...i,form}
   const graph=assembly(edited,infer(edited,m,field),field,['#b27937','#699636'],true)
   verifySolid(graph,edited)
   const p=editorial(data,stories[0],a,[edited])
   assert.equal(restore(JSON.stringify(p),data)?.project.blocks[a.id][0].form,form)
   assert.equal(transfer(data,d,[edited])[0].form,form)
   assert.equal(summary([i,edited],data.library).length,2)
 }
 for(const bad of ['__proto__','constructor','lost',1]){
   const p=editorial(data,stories[0],a,[{...i,form:bad as Shape}])
   assert.equal(restore(JSON.stringify(p),data),null)
 }
})
test('unseen cross sections taper at edges and keep a through-opening clear',()=>{
 const m=cases[0],i={...item(m,'sample',0,0),form:'sculpt' as const}
 const field={depth:new Uint8Array(3136).fill(66),mask:new Float32Array(16384)}
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){
   const r=Math.hypot(x-64,y-64)
   if(r>18&&r<57)field.mask[128*y+x]=1
 }
 const test={...m,box:[0,0,128,128] as [number,number,number,number]}
 const graph=assembly(i,infer(i,test,field),field,['#bbbbbb','#444444'],true)
 graph.updateMatrixWorld(true)
 function rays(x:number){
   return new T.Raycaster(new T.Vector3(x*i.w/1000,i.h/2000,-5),new T.Vector3(0,0,1)).intersectObject(graph,true)
 }
 assert.equal(rays(0).length,0)
 assert.ok(rays(.31).length>=2)
 assert.ok(rays(.49)[0].distance>rays(.31)[0].distance)
})

import {editions,edition} from '../src/planner/editions.ts'
import {projection} from '../src/planner/fabrication.ts'
test('ten distinct calibrated models per category, with separate printed and plain states',async()=>{
 const groups=new Map<string,number>()
 assert.equal(new Set(editions.map(e=>e.post)).size,80)
 for(const e of editions){
   const {m,d:field}=await fieldFor(e.post)
   groups.set(m.group,(groups.get(m.group)||0)+1)
   const i=item(m,'display',0,0)
   assert.equal(edition(i,m.post),e)
   assert.deepEqual([i.w,i.d,i.h],[e.w,e.d,e.h])
   assert.equal(edition({...i,crop:[0,0,128,128]},m.post),undefined)
   assert.equal(edition({...i,form:'rack'},m.post),undefined)
   const node=assembly(i,infer(i,m,field),field,[e.base,e.trim],true)
   assert.ok(new T.Box3().setFromObject(node,true).getSize(new T.Vector3()).length()>0)
   verifySolid(node,i)
   const hidden={...i,noPrint:true}
   assert.equal(summary([i,hidden],data.library).length,2)
   const yard=data.floors.find(f=>f.id==='yard-175303948')!
   assert.equal(transfer(data,yard,[hidden])[0].noPrint,true)
 }
 assert.equal(groups.size,8)
 for(const count of groups.values())assert.equal(count,10)
})
test('poster perspective maps all four corners to the selected source graphic',()=>{
 const q:[number,number,number,number,number,number,number,number]=[26,23,133,14,168,177,57,135]
 const uv=projection(q)
 for(const [j,[x,y]] of [[0,0],[1,0],[1,1],[0,1]].entries()){
   const [u,v]=uv(x,y)
   assert.ok(Math.abs(u*200-q[2*j])<1e-8)
   assert.ok(Math.abs((1-v)*200-q[2*j+1])<1e-8)
 }
 assert.throws(()=>projection([0,0,0,0]))
})

import {clearance} from '../src/planner/contact.ts'
import {meter} from '../src/planner/radiance.ts'
import {finishFor} from '../src/planner/finishes.ts'
test('contact map retains gaps and follows the model when placed and rotated',()=>{
 const root=new T.Group()
 for(const x of [-.3,.3]){
   const leg=new T.Mesh(new T.BoxGeometry(.1,.8,.14),new T.MeshStandardMaterial())
   leg.position.set(x,.4,0)
   leg.castShadow=true
   root.add(leg)
 }
 for(const angle of [0,1]){
   root.position.set(6*angle,0,8*angle)
   root.rotation.y=angle
   const q=clearance(root,1,1,100,.45)
   assert.ok(q[50*100+20]<.001)
   assert.ok(q[50*100+80]<.001)
   assert.ok(q[50*100+50]>.44)
 }
})
test('photo light meter follows the window and stays finite in darkness',()=>{
 const pixels=new Uint8ClampedArray(400)
 const dark=meter(pixels,10,10)
 assert.ok([dark.side,dark.mean,...dark.tint.toArray(),...dark.ground.toArray()].every(Number.isFinite))
 for(const side of [-1,1]){
   for(let j=0;j<100;j++)pixels.fill((j%10-4.5)*side>0?235:37,4*j,4*j+3)
   assert.ok(meter(pixels,10,10).side*side>.4)
 }
})
test('separate metal, rubber, printed and transparent parts on the same fixture',()=>{
 assert.equal(finishFor('타이어',0,0,false),'rubber')
 assert.equal(finishFor('스포크',0,0,false),'metal')
 assert.equal(finishFor('손잡이',175262982,.7,false),'brass')
 assert.equal(finishFor('사례 인쇄면',175964205,0,false),'coated')
 assert.equal(finishFor('유리',0,.2,true),'clear')
})

import {calibration,linkedPlan,readWebsiteFile,websitePick} from '../src/planner/exchange.ts'
const websiteFrames=[['a1',175421371,1024,857,9765,17252650],['a2',175421371,1008,900,8971,16370438],['d1',175521461,1024,635,14600,22256098]]
const webSource='#pick?topic=experience&floor=a1&items=sign%2Cdesk%2Cphoto&frame=175421371.9765.17252650&pos=sign.8644.8920.640.350.1300.0.5.175262918%7Edesk.8488.6694.1950.740.900.0.0.175262973%7Ephoto.5693.7194.2100.560.1940.290.2.175262986'
test('renewal placement links preserve calibrated coordinates, rotation, finish and post IDs',()=>{
 assert.deepEqual(calibration(data),websiteFrames)
 const p=linkedPlan(webSource,data)
 assert.deepEqual(p.blocks.a1.map(i=>[i.k,i.x,i.y,i.angle,i.mat]),[
  ['case-175262918',8644,8920,0,5],['case-175262973',8488,6694,0,0],['case-175262986',5693,7194,290,2]])
 assert.ok(restore(JSON.stringify(p),data)?.project.layout)
 for(const bad of ['&floor=a2','&pos='])assert.throws(()=>linkedPlan(webSource+bad,data))
 for(const [a,b] of [['9765','0'],['175262918','999999999'],['8644','0'],['290','361'],['sign%2C','info%2C']])assert.throws(()=>linkedPlan(webSource.replace(a,b),data))
})
test('homepage file import keeps project metadata, rejects invalid placements and ignores custom fields',()=>{
 const i={id:'one',k:'shelf',postId:177065061,x:7822,y:7025,w:1250,d:480,h:1580,angle:0,mat:1}
 const input={format:'thewkly-placement/1',frame:websiteFrames,revision:1,title:'테스트',intent:'체험',flow:'입장',floor:'a1',blocks:{a1:[{...i,photo:'ignore'}],a2:[],d1:[]},trials:[1]}
 const p=readWebsiteFile(JSON.stringify(input),data)
 assert.equal(p.blocks.a1[0].k,'case-177065061')
 assert.equal(p.title,'테스트');assert.ok(!('photo' in p.blocks.a1[0])&&!('trials' in p))
 for (const update of [{frame:[]},{floor:'other'},{revision:2},{blocks:{...input.blocks,a1:[i,{...i,id:'two'}]}},{blocks:{...input.blocks,a2:[i,i]}}]){
   assert.throws(()=>readWebsiteFile(JSON.stringify({...input,...update}),data))
 }
})
test('website links bind public item and venue identifiers without silently substituting a different scene',()=>{
 for(const s of facades)assert.equal(websitePick('#web?space='+s.post,data).floor.post,s.post)
 for(const e of editions)assert.equal(websitePick('#web?post='+e.post,data).model.post,e.post)
 assert.equal(websitePick('#web?space=175421371&floor=a2',data).floor.id,'a2')
 for(const q of ['space=175521461&floor=a1','post=999999999','post=1.2','floor=bad'])assert.throws(()=>websitePick('#web?'+q,data))
})
