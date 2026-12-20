import {unpackField} from './decode'
import {byKind,type Capture} from './archive'
import type {Item,Kind} from './geometry'

const files=import.meta.glob<Record<string,string>>('./surface[0-9][0-9]*.ts',{import:'default'})
export type SurfaceData={image?:HTMLImageElement;depth:Uint8Array;mask:Float32Array}
const cache=new Map<Kind,SurfaceData>()
const pending=new Map<Kind,Promise<void>>()
export function surface(k:Kind){return cache.get(k)}
async function read(c:Capture){
 const file=files['./surface'+String(c.part).padStart(2,'0')+'.ts']
 const encoded=c.encoded||(await file())[c.post]
 const bytes=Uint8Array.from(atob(encoded),s=>s.charCodeAt(0))
 const decompressed=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
 const data=new Uint8Array(await new Response(decompressed).arrayBuffer())
 return unpackField(data)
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
