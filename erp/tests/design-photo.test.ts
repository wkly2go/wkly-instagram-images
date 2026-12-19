import assert from 'node:assert/strict'
import test from 'node:test'
import {analyze,solid,dimensions,texture,footprintXY,tintPixels,TH,TW} from '../src/trial/scan.ts'
import {fromScan,make,takeoff,seed} from '../src/trial/catalog.ts'
import {readDrawing,vector} from '../src/trial/vector.ts'
import {parsePhotos,validImage} from '../src/trial/gallery.ts'
const card={group:'제품',post:12345,img:'20261025/986b5b9cf32d7.jpg',brand:'예시'}
const pixels={width:80,height:80,data:new Uint8ClampedArray(80*80*4).fill(148)} as ImageData
const mask=Uint8Array.from({length:6400},(_,n)=>n%80>=15&&n%80<=65&&Math.floor(n/80)>=10&&Math.floor(n/80)<=70?240:0)
const z=Uint8Array.from({length:6400},(_,n)=>Math.floor(n%80)*3)
const v={pixels,mask,z,ai:true}
test('isolate largest object and scale from measured width',()=>{
 const a=analyze(v,card)
 assert.equal(a.ratio,1.2)
 assert.deepEqual(dimensions(a.ratio,500,.5,'relief'),{w:500,d:250,h:600})
 assert.equal(dimensions(a.ratio,765,.5,'turn').d,765)
 assert.notEqual(analyze(v,card,[0,.1,.5,.9]).ratio,a.ratio)
})
test('mesh area, scale and footprint change with actual depth and form',()=>{
 const {scan}=analyze(v,card)
 const box=solid({...scan,form:'box'},2,.5,1)
 assert.ok(Math.abs(box.area-7)<.000001)
 assert.ok(Math.abs(box.front-2)<.000001)
 const a=footprintXY({...scan,form:'relief'},2,.5)
 assert.ok(a[2][1]>a.at(-1)![1]+.1)
 for(const form of ['box','relief','panel','turn'] as const){
  const m=solid({...scan,form},1,.6,1.2)
  assert(m.positions.every(Number.isFinite)&&m.area>m.front&&m.front>0)
  const edges=new Map<string,number>()
  for(let i=0;i<m.faces.length;i+=3)for(let j=0;j<3;j++){
   const pair=[m.faces[i+j],m.faces[i+((j+1)%3)]].sort((a,b)=>a-b).join('/')
   edges.set(pair,(edges.get(pair)??0)+1)
  }
  assert([...edges.values()].every(n=>n===2))
 }
})
test('metadata round trip, textures are optional, material quantity follows size',()=>{
 const {scan}=analyze(v,card),it=make(fromScan(scan,600,330,750,1,'demo'),'demo',100,250)
 assert(!it.fixture?.scan?.print)
 const before=takeoff(it)
 assert(takeoff({...it,h:1500})[0].qty>before[0].qty)
 scan.print=texture(v,scan)
 assert.equal(tintPixels(scan.print).length,TW*TH*4)
 assert.equal(takeoff(it).length,before.length+1)
 const drawing=vector({...seed(true),items:[it]})
 assert.deepEqual(readDrawing(drawing).items[0],it)
 scan.z='malformed'
 assert.throws(()=>readDrawing(vector({...seed(true),items:[it]})))
})
test('website accepts only thumbnail paths and ignores missing or repeated photos',()=>{
 const photo='bmode=view&idx=12345&t=board https://cdn.imweb.me/thumbnail/'+card.img
 assert.equal(parsePhotos(photo+photo+'bmode=view&idx=12346 https://example.com/test').length,1)
 assert(!validImage('../foo.png'))
 assert(!validImage('https://example.org/thumbnail/20261025/986b5b9cf32d7.jpg'))
})
