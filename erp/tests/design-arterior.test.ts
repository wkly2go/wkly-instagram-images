import assert from 'node:assert/strict'
import {test} from 'node:test'
import {seed,takeoff,examples,finishes,make} from '../src/trial/catalog.ts'
import {readDrawing,vector,mergePlans} from '../src/trial/vector.ts'

test('all six models generate quantities and provisional prices for all finishes',()=>{
  assert.equal(examples.length,6)
  for(const e of examples)for(const [index,m] of finishes.entries()){
    const item=make(e,'x',10,20,index)
    const rows=takeoff(item)
    assert.equal(rows[0].name,m.name)
    assert.equal(rows[0].rate.won,m.price)
    assert(rows.every(r=>r.qty>0&&r.amount===Math.round(r.qty*r.rate.won)))
    assert(rows.some(r=>r.unit==='EA'&&r.qty===1))
    assert.deepEqual(rows,takeoff({...item,rot:90}))
  }
})
test('shelf dimensions change board area and frame length, approved rate only affects one line',()=>{
 const a=make(examples[3],'s',0,0)
 a.w=2000;a.h=1700;a.d=450
 a.fixture!.rates={panel:{won:100000,source:'test'}}
 const rows=takeoff(a)
 assert.equal(rows[0].qty,3.6)
 assert.equal(rows[0].amount,360000)
 assert.equal(rows[1].qty,26.4)
 assert.equal(rows[1].rate.source,'예시 단가')
})
test('SVG metadata round-trips, including markup-like names and notes',()=>{
 const a=seed()
 a.items[0].name='A & <B> </metadata><script>alert(1)</script>'
 const raw=vector(a)
 assert(!raw.includes('<script>'))
 assert.deepEqual(readDrawing(raw),a)
 assert.throws(()=>readDrawing('<svg/>'))
 assert.deepEqual(readDrawing(vector(seed(true))),seed(true))
})
test('unrelated concurrent edits merge without losing rows',()=>{
 const initial=seed(),a=seed(),b=seed()
 a.items[0].w+=70
 b.items[1].x+=80
 b.items.push(make(examples[5],'z',100,300))
 const out=mergePlans(initial,a,b)
 assert.equal(out.items[0].w,a.items[0].w)
 assert.equal(out.items[1].x,b.items[1].x)
 assert.equal(out.items.length,b.items.length)
 assert.deepEqual(mergePlans(initial,b,a),out)
})
test('same object, delete/edit, wall and dependent opening edits stop instead of overwriting',()=>{
 const a=seed(),b=seed()
 a.items[0].x+=1;b.items[0].x+=2
 assert.throws(()=>mergePlans(seed(),a,b),{name:'PlanConflict'})
 a.items.shift()
 assert.throws(()=>mergePlans(seed(),a,b),{name:'PlanConflict'})
 const c=seed(),d=seed()
 c.walls[3].x1+=500
 d.openings[0].height=2100
 assert.throws(()=>mergePlans(seed(),c,d),{name:'PlanConflict'})
})
test('20 independent edit sequences can be merged into a shared drawing',()=>{
 const base=seed(true)
 let out=base
 for(let i=0;i<20;i++){
   const a=seed(true);a.items.push(make(examples[i%6],String(i),i*100,500))
   out=mergePlans(base,a,out)
 }
 assert.equal(readDrawing(vector(out)).items.length,20)
})

import {dxfToWalls,parseDxf,planToDxf} from '../src/lib/designDxf.ts'
import {roomArea} from '../src/lib/designPlan.ts'
test('wide glass keeps the enclosure on DXF import, empty gaps stay open',()=>{
 const room=seed();room.items=[]
 const d=parseDxf(planToDxf(room)),o={layers:['A-WALL'],scale:1,pair:true,thickness:100}
 const out=dxfToWalls(d,o)
 assert.equal(out.walls.length,4)
 assert.equal(roomArea(out.walls),33)
 assert.equal(out.openings.find(o=>o.kind==='window')?.width,3200)
 const noGlass={...d,segments:d.segments.filter(s=>s.layer!=='A-GLAZ')}
 assert.equal(dxfToWalls(noGlass,o).openings.filter(x=>x.kind==='window').length,0)
 assert.equal(roomArea(dxfToWalls(noGlass,o).walls),null)
})
