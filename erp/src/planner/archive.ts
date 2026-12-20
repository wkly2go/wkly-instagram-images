import {records} from './records.ts'
import {models} from './venues.ts'
import type {Crop,Item,Model} from './geometry.ts'

export type Capture=Model&{aspect:number;box?:Crop;group:string;part:number;photo:string}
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
 return {w,h,d:round(Math.min(w,h)*ratio)}
}
export const cases:Capture[]=records.map(([post,img,brand,group,aspect,rect,part])=>{
 const box=rect.length?rect as Crop:undefined
 return {k:`case-${post}`,post,img,brand,group,part,aspect,box,photo:'https://cdn.imweb.me/'+img,
   name:group+' · '+String(post).slice(-5),desc:box?'사진 입체 모형':'장면 입체 모형',
   mat:1,...dimensions(group,aspect,box)}
})
export const library:Model[]=[...models,...cases]
export const byKind=new Map(cases.map(m=>[m.k,m]))
export const strength=(i:Item)=>i.relief??(i.crop||!byKind.get(i.k)?.box?36:68)
