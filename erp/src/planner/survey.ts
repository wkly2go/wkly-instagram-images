import type {Floor,Item} from './geometry.ts'
import {surveys} from './viewIndex.ts'

export const cols=80,rows=60
export function unpack(bytes:Uint8Array){
 if(bytes.length!==cols*rows)throw Error('잘못된 깊이 크기')
 const z=new Float32Array(bytes.length)
 let value=0
 for(let i=0;i<bytes.length;i++){
   value=((i%cols?value:0)+bytes[i])&255
   if(value>127)throw Error('잘못된 깊이 범위')
   z[i]=value/127
 }
 return z
}

// Pinhole camera. A larger disparity sample means a nearer surface.
// At rest every vertex projects to the original photo pixel, including
// images with a shifted horizon. A small baseline limits occluded gaps.
export function lens(f:Floor,index:number,aspect:number){
 const front=!!f.front
 const arcade=f.post===176896915
 const street=arcade&&front&&index<2
 const outline=f.outline.map(([x,z])=>[x/1000,z/1000])
 const span=(j:number)=>Math.max(...outline.map(p=>p[j]))-Math.min(...outline.map(p=>p[j]))
 const size=Math.hypot(span(0),span(1))
 const far=front?Math.max(14,size*2):Math.max(5,Math.min(36,size))
 const near=front?Math.max(3,far*.16):Math.min(2,far*.18)
 const horizon=street?(index===0?.801:.735):front?.61:.48
 const tan=Math.tan(Math.PI*(aspect<1?70:53)/360)
 const height=1.55
 const depth=(s:number)=>1/((1-s)/far+s/near)
 function vertex(u:number,v:number,s:number){
   const d=depth(s)
   return [(u-.5)*2*tan*aspect*d,(horizon-v)*2*tan*d,-d] as const
 }
 const yaw=f.id==='v24-fpm1'?[90,-90,-14][index]:street&&index===1?26:0
 return {near,far,horizon,tan,height,vertex,yaw,base:street?(index===0?.906:.861):front?.816:.732}
}

export function frameLayout(items:Item[]){
 if(!items.length)return {x:0,z:0,radius:0}
 const xs=items.map(i=>i.x),ys=items.map(i=>i.y)
 const x=(Math.min(...xs)+Math.max(...xs))/2000,z=(Math.min(...ys)+Math.max(...ys))/2000
 return {x,z,radius:Math.max(...items.map(i=>Math.hypot(i.x/1000-x,i.y/1000-z)+Math.hypot(i.w,i.d)/2000))}
}

export function materialStudy(f:Floor){
 const s=surveys[f.id]
 const style=f.id==='v12-fp1f'?'한옥':/^v24-fpa/.test(f.id)?'목구조':/^v24-fpm/.test(f.id)?'노출 철골':
   /^(v0-|v5-fp[abc]|v6-|v11-fp[ac]|v20-|v21-plan1|v25-fp1|a[12])/.test(f.id)?'산업형':
   /^(v15-|v16-|v17-|v7-|v27-)/.test(f.id)?'우드':'일반'
 return {style,ground:s?.ground,wall:s?.wall,side:s?.key||0,wood:['한옥','목구조','우드'].includes(style),count:s?.files.length||0}
}
