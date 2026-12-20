import test from 'node:test'
import assert from 'node:assert/strict'
import {check,findSpot,footprint,item,summary,permittedItem,type Pt} from '../src/planner/geometry.ts'
import {floors,models,sample} from '../src/planner/venues.ts'
import {allowed,tier,grants,type Grant} from '../src/planner/policy.ts'
import {manifest,workspace} from '../src/planner/service.ts'

const [a,b,d]=floors, chairs=sample(a), sign=chairs[0]
test('all calibrated example arrangements are valid',()=>{
 assert.deepEqual(floors.map(f=>f.ref),[9765,8971,14600])
 assert.deepEqual(floors.map(f=>sample(f).length),[6,5,6])
 for(const f of floors){
  const list=sample(f)
  for(const i of list){
   assert.ok(permittedItem(i,models))
   assert.equal(check(f,i,list),'')
  }
  const [doc]=manifest('staff',[{id:f.id,items:list}])
  assert.equal(doc.quantities.reduce((n,q)=>n+q.count,0),list.length)
 }
})
test('a spare space is found in millimetres for all nine furniture types and a duplicate',()=>{
 assert.equal(models.length,9)
 for(const f of floors)for(const m of models){
  const next=findSpot(f,item(m,'new',f.width*f.scale/2,f.height*f.scale/2),sample(f))
  assert.ok(next,m.name+' '+f.id)
  assert.equal(check(f,next,sample(f)),'')
 }
 const twin=findSpot(a,{...chairs[1],id:'twin'},chairs)
 assert.ok(twin)
 assert.notEqual(twin.x+','+twin.y,chairs[1].x+','+chairs[1].y)
 assert.equal(summary([...chairs,twin],models)[1].count,2)
 assert.equal(summary([...chairs,{...twin,mat:4}],models).length,7)
})
test('rotation changes dimensions and movement is checked against the plan',()=>{
 const i={...sign,w:1000,d:200,x:1200,y:1700,angle:90}
 assert.deepEqual(footprint(i)[0].map(Math.round),[1300,1200])
 assert.match(check(a,{...sign,x:0,y:0},[]),/벽/)
 assert.match(check(a,{...sign,id:'other'},chairs),/겹침/)
 assert.match(check(d,{...sign,h:2031},[]),/층고/)
 assert.match(check(d,{...sign,x:Math.round(490*d.scale),y:Math.round(310*d.scale)},[]),/벽/)
})
test('doorways, stairs and columns are reserved',()=>{
 for(const [f,name] of [[a,'계단'],[a,'기둥'],[a,'주출입구'],[b,'화장실 출입'],[d,'마당 출입구']] as const){
  const points=f.blocks.find(b=>b.label===name)!.poly
  const [x,y]=points.reduce<Pt>((s,p)=>[s[0]+p[0]/points.length,s[1]+p[1]/points.length],[0,0])
  assert.equal(check(f,{...sign,x,y,w:110,d:110},[]),name+' 간섭')
 }
})
test('malformed projects, collisions and unsupported exports are blocked',()=>{
 const row={id:a.id,items:chairs}
 assert.throws(()=>manifest('staff',[row,row]))
 assert.throws(()=>manifest('staff',[row,{id:d.id,items:sample(d)}]))
 assert.throws(()=>manifest('staff',[{...row,id:'unknown'}]))
 for(const items of [[],Array(37).fill(sign),[sign,sign],[sign,{...sign,id:'new'}],[{...sign,mat:6}],[{...sign,x:NaN}],[{...sign,angle:360}],[{...sign,h:-5}]]){
  assert.throws(()=>manifest('staff',[{...row,items}]))
 }
 const out=JSON.stringify(manifest('staff',[{...row,items:[{...sign,...{note:'secret'}}]}]))
 assert.doesNotMatch(out,/http|image|img|secret|outline|[.]jpg/)
 assert.throws(()=>manifest('free',[row]))
 assert.throws(()=>manifest('plus',[row]))
})
const now=Date.parse('2026-04-05T00:00:00Z')
test('staff default, no self-granted or expired plus access',()=>{
 const user={id:'person',user_metadata:{planner_tier:'plus',planner_until:'2030-01-01'}}
 assert.equal(tier(user,undefined,true,now),'staff')
 assert.equal(tier(user,undefined,false,now),null)
 assert.equal(tier(user,'subscription',false,now),'free')
 for(const until of ['2026-04-05','invalid','2025-01-01','2030-01-01']){
   assert.equal(tier({...user,app_metadata:{planner_tier:'plus',planner_until:until}},'subscription',false,now),until==='2030-01-01'?'plus':'free')
 }
 assert.deepEqual(workspace('free').features,{label:'무료',limit:5,three:false,export:false})
 assert.equal(workspace('plus').features.limit,36)
})
test('independent permissions, no raw reference pictures or uncleared venues for subscribers',()=>{
 const grant:Grant={commercial:true,screen:true,adapt:true,document:false,expires:'2099-01-01',evidence:'unit-only'}
 for(const g of [undefined,{...grant,evidence:''},{...grant,withdrawn:true},{...grant,expires:'2026-01-01'},{...grant,commercial:false}])assert.equal(allowed(g,'adapt',now),false)
 assert.equal(allowed(grant,'document',now),false)
 for(const p of ['free','plus'] as const){
   assert.equal(workspace(p).floors.length,0)
   assert.ok(workspace(p).library.every(m=>!m.img))
 }
 try{
   grants.a1=grant
   assert.equal(workspace('free').examples.a1.length,5)
   assert.equal(workspace('plus').floors[0].image,undefined)
   assert.equal(workspace('plus').floors.length,1)
   const rows=[{id:'a1',items:chairs}]
   assert.throws(()=>manifest('plus',rows),/document/)
   grants.a1={...grant,document:true}
   assert.equal(manifest('plus',rows)[0].quantities.length,6)
   grants.a1={...grant,screen:false}
   assert.equal(workspace('plus').floors.length,0)
 }finally{delete grants.a1}
})
