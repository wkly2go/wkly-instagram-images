import type {Listed,Processed} from './watch.ts'

// While the shared job is queued, build the same compact field in a local
// browser worker. No upload, server token or visitor photo is needed.
export function field(width:number,height:number,mask:Uint8Array,z:Uint8Array){
 if(width*height!==z.length||mask.length!==z.length)throw Error('invalid photo input')
 const out=new Uint8Array(5184)
 function resize(a:Uint8Array,n:number){
   const sum=new Float32Array(n*n),counts=new Uint16Array(n*n)
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
     const id=Math.floor(y*n/height)*n+Math.floor(x*n/width)
     sum[id]+=a[y*width+x];counts[id]++
   }
   return sum.map((v,i)=>v/(counts[i]||1))
 }
 const dep=resize(z,56),selection=resize(mask,128)
 let last=0
 for(let j=0;j<dep.length;j++){
   const a=Math.round(dep[j]*95/255)
   out[j]=j%56?a-last:a;last=a
 }
 const todo=new Uint8Array(16384)
 for(let i=0;i<todo.length;i++)if(selection[i]>106)todo[i]=1
 const regions:number[][]=[]
 let largest=0
 for(let p=0;p<todo.length;p++){
   if(!todo[p])continue
   const list=[p];todo[p]=0
   for(let k=0;k<list.length;k++){
     const i=list[k]
     for(const q of [i-128,i+128,i%128?i-1:-1,i%128===127?-1:i+1]){
       if(todo[q]){todo[q]=0;list.push(q)}
     }
   }
   if(list.length>=28){regions.push(list);largest=Math.max(largest,list.length)}
 }
 let l=128,t=128,r=0,b=0,total=0,conf=0
 for(const list of regions)if(list.length>=largest*.14)for(const id of list){
   const x=id%128,y=id>>7
   l=Math.min(x,l);t=Math.min(t,y);r=Math.max(r,x+1);b=Math.max(b,y+1)
   out[3136+(id>>3)]|=1<<(7-id%8)
   total++;conf+=selection[id]
 }
 const ok=total>590&&total<14418&&Math.min(r-l,b-t)>=19&&total/((r-l)*(b-t))>.175&&conf/total>151
 return {out,box:ok?[l,t,r,b]:[]}
}
let worker:Worker|undefined,id=0,timer=0
function clearWorker(){worker?.terminate();worker=undefined}
type Progress=(status:string)=>void
let serial=Promise.resolve()
function maps(pixels:ImageData,onStep?:Progress){
 const next=serial.then(()=>infer(pixels,onStep))
 serial=next.then(()=>{},()=>{})
 return next
}
async function infer(pixels:ImageData,onStep?:Progress){
 clearTimeout(timer)
 const current=worker??=new Worker(new URL('../trial/vision.worker.ts',import.meta.url),{type:'module'})
 const seq=++id
 try{
   return await new Promise<{mask:Uint8Array;z:Uint8Array}>((resolve,reject)=>{
     const expire=window.setTimeout(()=>{clearWorker();reject(Error('analysis timeout'))},95000)
     current.onerror=()=>{clearTimeout(expire);clearWorker();reject(Error('worker'))}
     current.onmessage=({data})=>{
       if(data.id!==seq)return
       if(data.step){onStep?.(data.step);return}
       clearTimeout(expire)
       if(data.error){clearWorker();reject(Error('analysis'))}
       else resolve(data)
     }
     current.postMessage({id:seq,pixels,root:location.origin+'/case-ai/'})
   })
 }finally{timer=window.setTimeout(clearWorker,20000)}
}
export async function modelNow(c:Listed,onStep?:Progress,url?:string,review?:(w:number,h:number,mask:Uint8Array,z:Uint8Array)=>void):Promise<Processed>{
 onStep?.('원본 사진 읽는 중')
 const image=new Image()
 image.crossOrigin='anonymous';image.referrerPolicy='no-referrer'
 image.src=url||'https://cdn.imweb.me/'+c.img
 await new Promise<void>((resolve,reject)=>{
   const giveUp=window.setTimeout(()=>reject(Error('photo timeout')),16000)
   image.decode().then(()=>{clearTimeout(giveUp);resolve()},err=>{clearTimeout(giveUp);reject(err)})
 })
 const aspect=image.naturalWidth/image.naturalHeight
 const canvas=document.createElement('canvas')
 const w=canvas.width=Math.max(128,Math.round(384*Math.min(1,aspect)))
 const h=canvas.height=Math.max(128,Math.round(384*Math.min(1,1/aspect)))
 const ctx=canvas.getContext('2d')!
 ctx.drawImage(image,0,0,w,h)
 const {mask,z}=await maps(ctx.getImageData(0,0,w,h),onStep)
 review?.(w,h,mask,z)
 onStep?.('윤곽과 깊이를 연결해 3D 표면 생성 중')
 const {out,box}=field(w,h,mask,z)
 const data=new Blob([out]).stream().pipeThrough(new CompressionStream('deflate'))
 const bytes=new Uint8Array(await new Response(data).arrayBuffer())
 return {...c,aspect,box,encoded:btoa(String.fromCharCode(...bytes))}
}
