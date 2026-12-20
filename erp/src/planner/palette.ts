import type {Crop} from './geometry.ts'
import type {Field} from './infer.ts'

// Reduce source colors to two material swatches. No image or UV projection.
const pixels=new WeakMap<HTMLImageElement,Uint8ClampedArray>()
export function swatches(image:HTMLImageElement,field:Field,box:Crop,cut:boolean){
 let data=pixels.get(image)
 if(!data){
   const canvas=document.createElement('canvas')
   canvas.width=canvas.height=64
   const c=canvas.getContext('2d')!
   c.drawImage(image,0,0,64,64)
   data=c.getImageData(0,0,64,64).data;pixels.set(image,data)
 }
 const [l,t,r,b]=box
 const votes=new Map<number,number[]>()
 for(let y=t;y<b;y+=2)for(let x=l;x<r;x+=2){
   if(cut&&field.mask[y*128+x]<.55)continue
   const n=((y>>1)*64+(x>>1))*4
   const R=data[n],G=data[n+1],B=data[n+2],k=(R>>5)*64+(G>>5)*8+(B>>5)
   const v=votes.get(k)||[0,0,0,0]
   v[0]++;v[1]+=R;v[2]+=G;v[3]+=B;votes.set(k,v)
 }
 const all=Array.from(votes.values()).sort((a,b)=>b[0]-a[0]).map(v=>v.slice(1).map(c=>Math.round(c/v[0])))
 const first=all[0]||[213,210,207]
 const next=all.find(rgb=>Math.hypot(...rgb.map((c,i)=>c-first[i]))>108)||[99,99,96]
 return [first,next].map(rgb=>'#'+rgb.map(c=>Math.max(26,c).toString(16).padStart(2,'0')).join(''))
}
