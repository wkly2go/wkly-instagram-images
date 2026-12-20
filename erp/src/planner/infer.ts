import type {Crop,Item} from './geometry.ts'
import {guides,type Shape} from './shape.ts'
export type Field={depth:Uint8Array;mask:Float32Array}
export type Analysis={shape:Shape;basis:string;levels:number;split:number;box:Crop;cut:boolean}
type Entry={post:number;group:string;box?:Crop}
const cap=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n))
export function depthAt(d:Field,x:number,y:number){
 const u=cap(x*56/128-.5,0,54.999),v=cap(y*56/128-.5,0,54.999)
 const a=Math.floor(u),b=Math.floor(v),j=b*56+a,s=u-a,t=v-b
 return ((d.depth[j]*(1-s)+d.depth[j+1]*s)*(1-t)+(d.depth[j+56]*(1-s)+d.depth[j+57]*s)*t)/95
}
export function infer(i:Item,m:Entry,d?:Field):Analysis{
 const box:Crop=i.crop||m.box||[0,0,128,128], [l,t,r,b]=box
 const W=r-l,H=b-t
 let area=0,both=0,gaps=0,narrow=0,twin=0,stem=0,split=.58,peak=0,levels=0
 const line:number[]=[]
 if(d)for(let y=t;y<b;y++){
   let count=0,sum=0,hole=0,past=false,openings=0
   for(let x=l;x<r;x++){
     if(d.mask[128*y+x]>.47){
       if(d.mask[128*y+l+r-1-x]>.47)both++
       if(hole>W*.04)openings++
       if(hole>W*.09)past=true
       count++;hole=0;sum+=depthAt(d,x+.5,y+.5)
     }else if(count)hole++
   }
   if(past)gaps++
   if(openings===2&&count>W*.34&&(y-t)/H<.53)twin++
   if((y-t)/H>.60&&(y-t)/H<.87&&count<W*.27)stem++
   if(count<W*.48)narrow++
   area+=count
   line.push(count?sum/count:depthAt(d,(l+r)/2,y+.5))
 }
 const cut=!!d&&!!m.box&&area>W*H*.115
 for(let k=3;k<H-3&&d;k++){
   const delta=Math.abs(line[k+2]+line[k+1]-line[k-2]-line[k-1])*.5
   const q=1-k/H
   if(delta>.095&&k>3&&Math.abs(line[k]-line[k-1])>.03)levels++
   if(q>.4&&q<.77&&delta>peak){peak=delta;split=q}
 }
 const guide=!i.crop&&guides[m.post]
 const ratio=i.w/i.h
 const sym=both/Math.max(1,area)
 let shape:Shape
 if(i.form)shape=i.form
 else if(guide)shape=guide[0]
 else if(i.round===true)shape='spin'
 else if(!m.post&&!cut)shape='sculpt'
 else if(m.group==='인포데스크')shape='desk'
 else if(['사인물','옥외광고'].includes(m.group))shape='board'
 else if(m.group==='외부파사드')shape=gaps>H*.18?'gate':'board'
 else if(cut&&sym>.85&&twin>H*.11&&stem>H*.12&&narrow>H*.19&&ratio<1.16)shape='cup'
 else if(cut&&sym>.79&&narrow>.14*H&&gaps<.06*H&&ratio<1.32)shape='spin'
 else if(cut&&gaps>H*.06&&area<W*H*.84)shape='sculpt'
 else if(cut&&(area<W*H*.74||gaps>H*.18||m.group==='굿즈&기프트'||i.crop))shape='sculpt'
 else if(!m.post&&cut)shape='sculpt'
 else if(m.group==='이벤트존')shape=ratio<.54?'kiosk':ratio>1.22?'desk':'booth'
 else if(m.group==='포토스팟')shape=ratio>.91?'gate':'booth'
 else if(m.group==='굿즈&기프트')shape=ratio<.8?'spin':'sculpt'
 else shape=ratio>1.25?'islandRack':ratio<.64&&sym>.74?'plinth':'rack'
 const basis=i.form?'직접 지정':guide?'사례별 구조 보정':cut?'윤곽 · 깊이 분석':'분류 · 비례 추정'
 return {shape,basis,box,cut,split:peak>.032?split:.58,levels:cap(3+Math.round(levels*.35),3,6)}
}
