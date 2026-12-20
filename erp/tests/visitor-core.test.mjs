import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const context=vm.createContext({structuredClone,document:{addEventListener(){}}})
for (const file of ['engine','archive','catalog','estimate','visitor-core']) {
  vm.runInContext(readFileSync(new URL('../portal/'+file+'.js',import.meta.url),'utf8'),context)
}
const definitions=readFileSync(new URL('../portal/studio.js',import.meta.url),'utf8')
vm.runInContext(definitions.slice(definitions.indexOf('const fiction='),definitions.indexOf('];',definitions.indexOf('const fiction='))+2),context)
const {E,catalog,topics,price}=vm.runInContext('({E:WKDesign,catalog:createWklyInventory(WK_ARCHIVE,WKDesign.models),topics:fiction,price:WKQuote.exampleUnit})',context)
const make=()=>context.createVisitorPlanner({engine:E,catalog,topics,price})
function check(p) {
  const {rows,floor}=p.read()
  const f=E.floors.find(x=>x.id===floor)
  for(const i of rows)assert.equal(E.check(f,i,rows),'')
  assert.equal(new Set(rows.map(i=>i.id)).size,rows.length)
  assert.equal(p.summary().count,rows.length)
  assert.equal(p.summary().exampleTotal,rows.reduce((n,i)=>n+price(i.k),0))
}
for (const t of topics) for (const f of E.floors) test(t.key+' on '+f.id,()=>{
  const p=make()
  p.start(t.key,f.id)
  check(p)
  assert.equal(p.read().rows.length,3)
  const s=p.serialize()
  const target=E.floors.find(x=>x.id!==f.id)
  p.changeFloor(target.id)
  check(p)
  p.undo()
  assert.equal(p.serialize(),s)
  const q=make()
  assert.ok(q.restore(s,t.key))
  assert.equal(q.serialize(),s)
})
test('catalog coverage, search, additions and totals for distinct sizes',()=>{
  const p=make()
  p.start('experience')
  const shapes=new Set()
  for(const ref of catalog.rows) {
    assert.equal(typeof price(ref.m.k),'number')
    const k=[ref.m.k,ref.m.w,ref.m.d,ref.m.h].join('/')
    if (shapes.has(k)) continue
    shapes.add(k)
    p.add(ref.post)
    check(p)
    p.undo()
  }
  assert.equal(p.search().count,catalog.rows.length)
  assert.ok(p.search('아무아쥬').count>0)
  const i=p.read().rows[0]
  p.add(i.postId)
  assert.equal(p.summary().items[0].qty,2)
  p.remove(i.id)
  assert.equal(p.summary().items[0].qty,1)
  p.remove(p.read().rows.at(-1).id)
  assert.equal(p.summary().flow.length,2)
})
test('invalid moves and malformed drafts cannot replace a valid draft',()=>{
  const p=make()
  const [a,b]=p.start('goods').rows, before=p.serialize()
  for(const [x,y] of [[0,0],[b.x,b.y],[NaN,0],[Infinity,1]])assert.throws(()=>p.move(a.id,x,y))
  assert.throws(()=>p.changeFloor('x'))
  assert.throws(()=>p.add(-2))
  assert.ok(!p.restore(before,'photo'))
  for(const input of ['!','null',before.replace(String(a.postId),'0'),before.replace(String(a.x),'1'),before.replace('"v":1','"v":2')])assert.ok(!p.restore(input,'goods'))
  assert.equal(p.serialize(),before)
  assert.ok(!p.canUndo())
  p.move(a.id,a.x+10,a.y)
  check(p)
  p.undo()
  assert.equal(p.serialize(),before)
})
test('empty draft remains empty after reload',()=>{
  const p=make()
  for (const i of p.start('photo').rows) p.remove(i.id)
  const q=make()
  assert.ok(q.restore(p.serialize(),'photo'))
  assert.equal(q.summary().count,0)
  assert.equal(q.summary().exampleTotal,0)
})

test('a full floor rejects additions without losing work',()=>{
  const p=context.createVisitorPlanner({engine:E,catalog,topics,price,limit:3})
  const first=p.start('goods').rows[0]
  const before=p.serialize()
  assert.throws(()=>p.add(first.postId))
  assert.equal(p.serialize(),before)
})
test('a different photo with the same shape does not inherit the removed activity',()=>{
  const p=make(),first=p.start('experience').rows[0]
  p.remove(first.id)
  p.add(catalog.rows.find(x=>x.m.k===first.k&&x.post!==first.postId).post)
  assert.equal(p.summary().flow.length,2)
})
