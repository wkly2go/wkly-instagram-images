import {byKind,type Capture} from './archive'
import type {Item,Kind} from './geometry'

const files=import.meta.glob<Record<string,string>>('./surface[0-9][0-9]*.ts',{import:'default'})
export type SurfaceData={image?:HTMLImageElement;depth:Uint8Array;mask:Float32Array;curve:Float32Array;round:boolean}
const cache=new Map<Kind,SurfaceData>()
const pending=new Map<Kind,Promise<void>>()
export function surface(k:Kind){return cache.get(k)}
export function rounded(i:Item){
 return i.round??(!i.crop&&!!surface(i.k)?.round)
}
function blur(field:Float32Array){
 const n=128,tmp=field.slice()
 for(let i=0;i<field.length;i++)tmp[i]=((i%n?field[i-1]:0)+2*field[i]+(i%n<127?field[i+1]:0))*.25
 for(let i=0;i<field.length;i++)field[i]=((tmp[i-n]||0)+2*tmp[i]+(tmp[i+n]||0))*.25
 return field
}
// Estimate a cross-section for each continuous scan line. Through-holes stay open.
function profile(mask:Float32Array,c:Capture){
 const curve=new Float32Array(mask.length)
 const [l,t,r,b]=c.box||[0,0,128,128]
 let overlap=0,total=0,narrow=0
 for(let y=t;y<b;y++){
   const offset=y*128
   let width=0
   for(let x=l;x<r;){
     if(!mask[x+offset]){x++;continue}
     const start=x
     while(x<r&&mask[offset+x])x++
     const span=x-start
     width+=span
     for(let j=start;j<x;j++){
       const u=2*(j+.5-start)/span-1
       curve[offset+j]=Math.sqrt((1-u*u)*span/(r-l))
       total++
       if(mask[offset+r+l-j-1])overlap++
     }
   }
   if(width>.05*(r-l)&&width<.6*(r-l))narrow++
 }
 const symmetric=overlap/total>.74&&narrow/(b-t)>.17
 const round=!!c.box&&((symmetric&&['이벤트존','포토스팟','VMD','굿즈&기프트'].includes(c.group))||(c.group==='굿즈&기프트'&&overlap/total>.65))
 return {curve:blur(blur(curve)),round}
}
async function read(c:Capture){
 const file=files['./surface'+String(c.part).padStart(2,'0')+'.ts']
 const encoded=c.encoded||(await file())[c.post]
 const bytes=Uint8Array.from(atob(encoded),s=>s.charCodeAt(0))
 const decompressed=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
 const data=new Uint8Array(await new Response(decompressed).arrayBuffer())
 if(data.length!==5184)throw Error('깊이 데이터를 확인하세요.')
 const depth=data.subarray(0,3136)
 for(let n=1;n<depth.length;n++)if(n%56)depth[n]+=depth[n-1]
 const mask=new Float32Array(16384)
 for(let j=0;j<mask.length;j++)mask[j]=(data[3136+(j>>3)]>>(7-j%8))&1
 return {depth,...profile(mask,c),mask:blur(blur(mask))}
}
function texture(src:string){
 return new Promise<HTMLImageElement|undefined>(resolve=>{
   const im=new Image()
   im.crossOrigin='anonymous';im.referrerPolicy='no-referrer'
   const timer=setTimeout(()=>resolve(undefined),18000)
   im.onload=()=>{clearTimeout(timer);resolve(im)}
   im.onerror=()=>{clearTimeout(timer);resolve(undefined)}
   im.src=src
 })
}
async function prepare(k:Kind){
 const m=byKind.get(k)
 if(!m)return
 const old=cache.get(k)
 if(old?.image){
   cache.delete(k);cache.set(k,old)
   return
 }
 if(pending.has(k))return pending.get(k)
 const job=Promise.all([old||read(m),texture(m.photo)]).then(([maps,image])=>{
   cache.set(k,{...maps,image})
   if(cache.size>48)cache.delete(cache.keys().next().value!)
 }).finally(()=>pending.delete(k))
 pending.set(k,job)
 return job
}
export async function loadPhotos(items:Item[]){
 const keys=[...new Set(items.map(i=>i.k).filter(k=>byKind.has(k)))]
 await Promise.all(keys.map(prepare))
 return keys.every(k=>!!cache.get(k)?.image)
}
