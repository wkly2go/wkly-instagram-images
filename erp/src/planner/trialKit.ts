import {arrangement} from './brief.ts'
import {findSpot,item,type Floor,type Item,type Kind,type Project} from './geometry.ts'
import {cases} from './archive.ts'
import type {Studio} from './service.ts'

export const trialPost=176896915
export function scenePair(data:Studio,post:number){
 const group=data.floors.filter(f=>f.post===post)
 const inside=group.find(f=>!f.openAir)!
 const out=group.find(f=>f.front)!
 const w=out.front!.width,d=out.front!.depth
 const outside:Item[]=[]
 function insert(k:Kind,x:number,y:number,angle=0){
   const m=data.library.find(m=>m.k===k)
   if(!m)return
   const row=findSpot(out,{...item(m,'demo-'+outside.length,800+w*x,1250+d*y),angle},outside)
   if(row)outside.push(row)
 }
 insert('info',.19,.35,12)
 insert('sign',.32,.73,348)
 insert('photo',.81,.22,349)
 insert('island',.75,.57)
 const xs=inside.outline.map(a=>a[0]),ys=inside.outline.map(a=>a[1])
 const anchor=(a:number[],u:number)=>Math.min(...a)+u*(Math.max(...a)-Math.min(...a))
 const indoors:Item[]=[]
 for(const [i,start] of arrangement(data,inside,['sign','desk','island']).entries()){
   const [u,v]=[[.31,.79],[.58,.58],[.79,.28]][i]
   const next=findSpot(inside,{...start,x:anchor(xs,u),y:anchor(ys,v)},indoors)
   if(!next)return {inside,out,outside,indoors:arrangement(data,inside,['sign','desk','island'])}
   indoors.push(next)
 }
 return {inside,out,outside,indoors}
}
export function trialProject(data:Studio):Project{
 const {inside,out,outside,indoors}=scenePair(data,trialPost)
 const blocks:Project['blocks']=Object.fromEntries(data.floors.map(f=>[f.id,[]]))
 blocks[inside.id]=indoors;blocks[out.id]=outside
 return {layout:'wkly-real-1',floor:out.id,revision:1,title:out.venue+' 실내외 팝업',blocks,
   intent:'건물 앞에서 안내와 촬영을 진행하고, 실내에서는 제품을 체험하도록 합니다.',
   flow:'외부 안내 데스크 → 포토존 → 진입 통로 → 실내 체험 테이블 → 상품 전시'}
}
export function labSource(floor:Floor){
 return cases.find(c=>c.post===(floor.openAir?175262968:175262982))||cases[0]
}

// A disposable test is independent of visitor drafts and the saved tour.
export function testProject(data:Studio,id:string):Project{
 const start=data.floors.find(f=>f.id===id)??data.floors.find(f=>f.id==='v24-fpm1')!
 const {inside,out,outside,indoors}=scenePair(data,start.post)
 const blocks:Project['blocks']=Object.fromEntries(data.floors.map(f=>[f.id,[]]))
 blocks[inside.id]=indoors;blocks[out.id]=outside
 if(start!==inside&&start!==out)blocks[start.id]=arrangement(data,start,['sign','desk','island'])
 return {layout:'wkly-real-1',floor:start.id,revision:1,title:start.venue+' 실내외 테스트',blocks,
   intent:'사진과 도면의 차이, 배치와 동선을 검토합니다.',flow:start.flow}
}
