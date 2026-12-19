import type {PlanGeometry} from '../lib/designPlan.ts'
import {footprintXY,NX,NY,TH,TW} from './scan.ts'
import {materialOf,modelOf} from './catalog.ts'
export function conflict(){
  const e=new Error('같은 위치에서 변경이 겹쳤습니다.')
  e.name='PlanConflict'
  return e
}
function equal(a:unknown,b:unknown){return JSON.stringify(a)===JSON.stringify(b)}
function combine<T>(a:T,b:T,c:T):T{
  if(equal(a,b))return c
  if(equal(a,c)||equal(b,c))return b
  throw conflict()
}
type Part={id:string;wall?:unknown}
const group=(a:Part|undefined,b:Part|undefined,id:string)=>typeof a?.wall==='string'?a.wall:typeof b?.wall==='string'?b.wall:id
function index<T extends Part>(rows:T[]){
  const map=new Map(rows.map(r=>[r.id,r]))
  if(map.size!==rows.length||rows.some(r=>!r.id))throw conflict()
  return map
}
function merge<T extends Part>(initial:T[],mine:T[],theirs:T[],own=new Set<string>(),remote=new Set<string>()){
  const a=index(initial),b=index(mine),c=index(theirs),out:T[]=[]
  for(const id of new Set([...c.keys(),...b.keys(),...a.keys()])){
    const x=a.get(id),y=b.get(id),z=c.get(id)
    const row=combine(x,y,z)
    if(row)out.push(row)
    if(!equal(y,z)){
      if(!equal(x,y))own.add(group(y,x,id))
      if(!equal(x,z))remote.add(group(z,x,id))
    }
  }
  return out
}
export function mergePlans(a:PlanGeometry,b:PlanGeometry,c:PlanGeometry):PlanGeometry{
  const own=new Set<string>(),remote=new Set<string>()
  const walls=merge(a.walls,b.walls,c.walls,own,remote)
  const openings=merge(a.openings,b.openings,c.openings,own,remote)
  if([...own].some(id=>remote.has(id))||openings.some(o=>!walls.some(w=>w.id===o.wall)))throw conflict()
  return {unit:'mm',height:combine(a.height,b.height,c.height),walls,openings,items:merge(a.items,b.items,c.items),
    rooms:merge(a.rooms??[],b.rooms??[],c.rooms??[]),notes:merge(a.notes??[],b.notes??[],c.notes??[])}
}
function xml(s:string){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
export function vector(g:PlanGeometry){
  const xs=[0,1000],ys=[0,1000],shapes:string[]=[]
  for(const w of g.walls){
    xs.push(w.x1,w.x2);ys.push(w.y1,w.y2)
    shapes.push(`<line x1="${Number(w.x1)}" y1="${Number(w.y1)}" x2="${Number(w.x2)}" y2="${Number(w.y2)}" stroke="#364044" stroke-width="${Number(w.t)}"/>`)
    for(const o of g.openings.filter(o=>o.wall===w.id)){
      const angle=Math.atan2(w.y2-w.y1,w.x2-w.x1)
      shapes.push(`<rect transform="translate(${Number(w.x1)} ${Number(w.y1)}) rotate(${angle*180/Math.PI})" x="${o.pos-o.width/2}" y="${-w.t/2}" width="${Number(o.width)}" height="${Number(w.t)}" fill="${o.kind==='door'?'white':'#a2cae4'}"/>`)
    }
  }
  for(const it of g.items){
    const x=Number(it.x),y=Number(it.y),w=Number(it.rot===90?it.d:it.w),h=Number(it.rot===90?it.w:it.d)
    xs.push(x,x+w);ys.push(y,y+h)
    const fill=modelOf(it)?materialOf(it).color:'#ddd'
    if(it.fixture?.scan){
      const points=footprintXY(it.fixture.scan,it.w,it.d).map(([a,b])=>it.rot===90?[x+w-b,y+a]:[x+a,y+b]).map(p=>p.map(v=>Number(v.toFixed(2))).join(',')).join(' ')
      shapes.push(`<polygon points="${points}" fill="${fill}" stroke="#444" stroke-width="8"/>`)
      continue
    }
    shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${it.shape==='round'?w/2:5}" ry="${it.shape==='round'?h/2:5}" fill="${fill}" stroke="#444" stroke-width="8"/><text x="${x+w/2}" y="${y+h/2}" font-size="70" text-anchor="middle">${xml(it.name)}</text>`)
  }
  const x=Math.min(...xs)-150,y=Math.min(...ys)-150
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${Math.max(...xs)-x+150} ${Math.max(...ys)-y+150}"><metadata id="wkly-plan-v1">${xml(JSON.stringify(g))}</metadata>${shapes.join('')}</svg>`
}
export function readDrawing(text:string):PlanGeometry{
  if(text.length>3600000)throw Error('크기 초과')
  const m=/<metadata id="wkly-plan-v1">([^<]+)<\/metadata>/.exec(text)
  if(!m)throw Error('잘못된 형식')
  const g=JSON.parse(m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')) as PlanGeometry
  if(g.unit!=='mm'||![g.items,g.openings,g.walls].every(Array.isArray))throw Error('평면 확인 필요')
  for(const it of g.items){
    const s=it.fixture?.scan
    if(!s)continue
    if(!s.card||typeof s.card.img!=='string'||typeof s.card.brand!=='string'||!['turn','panel','relief','box'].includes(s.form)||s.edges?.length!==2*(NY+1)||!s.edges.every((x,i)=>Number.isInteger(x)&&x>=0&&x<=1000&&(!(i%2)||x>=s.edges[i-1]))||atob(s.z).length!==(NX+1)*(NY+1)||(s.print&&atob(s.print).length!==TW*TH*2))throw Error('사진 모델 형식을 확인하세요.')
  }
  return g
}
