import {guideSize} from './shape.ts'
import batch from './popup-updates.json' with {type:'json'}
import {processed,type Processed} from './watch.ts'
import {records} from './records.ts'
import {models} from './venues.ts'
import type {Crop,Model,Kind,Project} from './geometry.ts'

export type Capture=Model&{encoded?:string;aspect:number;box?:Crop;group:string;part:number;photo:string}
const groups:Record<string,[number,number]>={
 'VMD':[1450,.38],'이벤트존':[1800,.4],'인포데스크':[1100,.52],'굿즈&기프트':[550,.54],
 '사인물':[1650,.16],'포토스팟':[2000,.26],'외부파사드':[2300,.14],'옥외광고':[2100,.12]
}
export const frame:Crop=[0,0,128,128]
export function dimensions(group:string,aspect:number,box:Crop=frame){
 const [height,ratio]=groups[group]||[1600,.3]
 const scale=aspect*(box[2]-box[0])/(box[3]-box[1])
 const round=(v:number)=>Math.min(6000,Math.max(100,Math.round(v/10)*10))
 const h=round(Math.min(height,3050/scale)),w=round(scale*h)
 // Allow room for inferred supports and a return, also for manual crops.
 const depth=group==='VMD'||group==='이벤트존'||group==='굿즈&기프트'?Math.max(.56,ratio):group==='포토스팟'?.5:ratio
 return {w,h,d:round(Math.min(w,h)*depth)}
}
function capture([post,img,brand,group,aspect,rect,part]:typeof records[number]):Capture{
 const box=rect.length?rect as Crop:undefined
 return {k:`case-${post}`,post,img,brand,group,part,aspect,box,photo:'https://cdn.imweb.me/'+img,
   name:group+' · '+String(post).slice(-5),desc:box?'윤곽 기반 입체 추정':'분류 기반 입체 추정',
   mat:1,...(guideSize(post)||dimensions(group,aspect,box))}
}
export const cases:Capture[]=records.map(capture)
export const library:Model[]=[...models,...cases]
export const byKind=new Map(cases.map(m=>[m.k,m]))
export function addCases(rows:Processed[]){
 const incoming:Capture[]=[]
 for(const c of rows){
   if(!processed(c)||byKind.has(`case-${c.post}`))continue
   const m=capture([c.post,c.img,c.brand,c.group,c.aspect,c.box,-1])
   m.encoded=c.encoded
   byKind.set(m.k,m);incoming.push(m)
 }
 cases.unshift(...incoming);library.push(...incoming)
 return incoming.length
}
addCases(batch.items as Processed[])

// Test results live in the current device's draft and are excluded from the public catalog.
export type LabResult={code:number;source:number;jpeg?:string;aspect:number;box:number[];encoded:string}
const labCases=new Map<Kind,LabResult>()
export function installLab(test:LabResult){
 const original=cases.find(m=>m.post===test.source)
 if(!Number.isSafeInteger(test.code)||test.code<1e12||!processed({post:1000,img:'upload/Stest/internal.jpg',brand:'체험',group:'VMD',aspect:test.aspect,box:test.box,encoded:test.encoded}))throw Error('변환 데이터를 확인하세요.')
 const local=test.source===0
 if(local?(!test.jpeg||test.jpeg.length>960000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(test.jpeg)):!original)throw Error('사진 데이터가 올바르지 않습니다.')
 const k:Kind=`case-${test.code}`
 const prior=byKind.get(k)
 if(prior){
   if(labCases.get(k)?.encoded!==test.encoded)throw Error('사진 번호를 확인하세요.')
   return prior
 }
 const m=capture([test.source,original?.img||'local',original?.brand||'내 사진',original?.group||'VMD',test.aspect,test.box,-2])
 m.k=k;m.encoded=test.encoded
 if(local){m.photo=test.jpeg!;m.name='내 아이템 '+String(test.code).slice(-4)}
 byKind.set(k,m);labCases.set(k,test);library.push(m)
 return m
}
export function withLab(p:Project){
 const ids=new Set(Object.values(p.blocks).flat().map(i=>i.k))
 const trials=Array.from(ids).flatMap(k=>labCases.get(k)||[])
 return trials.length?{...p,trials}:p
}
