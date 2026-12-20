import {item,findSpot,check,permittedItem,type Project,type Item,type Kind,type Floor} from './geometry.ts'
import {installLab} from './archive.ts'
import {validFront,resizeGrounds} from './grounds.ts'
import type {Studio} from './service.ts'

export type Story={id:string;floor:string;label:string;heading:string;intro:string;intent:string;steps:[Kind,string,string][]}
export const stories: Story[]=[
 {id:'experience',floor:'a1',label:'제품 체험',heading:'17.5평에 체험 테이블과\n포토존을 함께\n놓을 수 있을까?',
 intro:'입구에서 체험을 안내하고, 제품을 써 본 손님이 안쪽에서 사진을 찍도록 해봤어요. 두 줄이 만나는 지점부터 확인해 보세요.',
 intent:'제품을 직접 써 보고 마음에 드는 제품을 골라 기념사진을 남길 수 있도록 합니다.',
 steps:[['sign','입장 안내','체험 순서를 입구 옆에 표시합니다. 문이 열리는 자리는 비워 두세요.'],
 ['desk','직접 체험','테이블 양쪽에서 제품을 써 봅니다. 직원이 제품을 채울 자리도 정해 두세요.'],
 ['photo','기념 촬영','체험을 마친 뒤 사진을 찍습니다. 촬영자가 뒤로 물러설 거리도 확인하세요.']]},
 {id:'goods',floor:'d1',label:'굿즈 판매',heading:'굿즈를 고르는 줄과\n받는 줄, 어디서\n나눌까?',
 intro:'한정 굿즈를 구경하는 사람과 이미 주문한 사람의 속도는 달라요. 대표 제품을 보여주는 곳과 수령 지점을 나눠 봤어요.',
 intent:'새 상품을 둘러보는 방문객과 주문한 상품을 수령하는 고객의 동선을 분리합니다.',
 steps:[['island','신상품 소개','대표 굿즈를 먼저 보여 줍니다. 구경하는 손님이 입구를 막지 않는지 살핍니다.'],
 ['shelf','옵션 비교','색과 크기별로 진열합니다. 선반 앞에서 고르는 사람 뒤로 지나갈 자리를 둡니다.'],
 ['info','주문 확인·수령','수령 위치는 진열대에서 떨어뜨립니다. 포장한 상품을 전달할 자리를 정합니다.']]},
 {id:'photo',floor:'a2',label:'촬영·참여',heading:'포토존 대기 줄이\n계단 앞을 막는다면?',
 intro:'계단을 오른 손님이 바로 멈추지 않도록 소품을 고르는 자리부터 안으로 옮겼어요. 사진 확인과 선물 수령도 나눠 봤어요.',
 intent:'촬영을 기다리는 방문객을 계단에서 떨어진 곳으로 안내하고 소품 선택과 기념품 수령을 분리합니다.',
 steps:[['rail','소품 선택','계단을 벗어난 곳에서 소품을 고릅니다. 반납하는 손님과 겹치지 않도록 합니다.'],
 ['photo','촬영','촬영 방향과 대기 방향을 엇갈리게 합니다. 대기 줄이 사진에 들어오는지 봅니다.'],
 ['event','참여 확인','사진을 확인하고 선물을 받습니다. 다음 손님은 기다리지 않고 촬영할 수 있어요.']]}
]
export function parseStart(hash:string,data:Studio){
 const options=stories.filter(s=>data.floors.some(f=>f.id===s.floor))
 const q=new URLSearchParams(hash.startsWith('#pick?')?hash.slice(6,580):'')
 const topic=options.find(s=>s.id===q.get('topic'))||options[0]
 const floor=data.floors.find(f=>f.id===q.get('floor'))||data.floors.find(f=>f.id===topic.floor)!
 const picks=(q.get('items')||'').split(',').filter((k):k is Kind=>data.library.some(m=>m.k===k))
 return {topic,floor,picks:picks.slice(0,data.features.limit)}
}
export function arrangement(data:Studio,f:Floor,kinds:Kind[],seeds:Item[]=[]):Item[]{
 if(!data.floors.some(x=>x.id===f.id)||kinds.length>data.features.limit)throw Error('공간과 집기 수를 확인하세요.')
 const list:Item[]=[]
 for(const k of kinds){
   const model=data.library.find(m=>m.k===k)
   if(!model)throw Error('이용할 수 없는 아이템입니다.')
   const first=!list.some(i=>i.k===k)
   const seed=first&&(seeds.find(i=>i.k===k)||data.examples[f.id].find(i=>i.k===k))
   const id=f.id+'-part-'+list.length
   const base=seed?{...seed,id}:item(model,id,f.width*f.scale/2,f.height*f.scale/2)
   const next=(seed&&!check(f,base,list))?base:findSpot(f,base,list)
   if(!next)throw Error(model.name+'을 놓을 빈자리가 부족합니다. 수량이나 공간을 바꿔 보세요.')
   list.push(next)
 }
 return list
}
export function editorial(data:Studio,s:Story,f:Floor,rows:Item[]):Project{
 const order=[...new Set(rows.map(i=>i.k))].map(k=>s.steps.find(t=>t[0]===k)?.[1]||data.library.find(m=>m.k===k)!.desc)
 return {revision:1,layout:'wkly-real-1',floor:f.id,title:f.venue+' '+s.label+' 팝업',intent:s.intent,flow:order.join(' → '),
   blocks:Object.fromEntries(data.floors.map(v=>[v.id,v.id===f.id?rows:[]]))}
}
export function readProject(raw:string|null,data:Studio):Project|null{
 if(!raw)return null
 try{
  const p=JSON.parse(raw)
  if(!p||!p.blocks||typeof p.blocks!=='object'||p.revision!==1||!data.floors.some(f=>f.id===p.floor)||![p.title,p.intent,p.flow].every(t=>typeof t==='string'&&t.length<=500))return null
  if(p.trials!==undefined){
    if(!Array.isArray(p.trials)||p.trials.length>180)return null
    for(const t of p.trials)installLab(t)
  }
  const blocks:Project['blocks']={}
  if(p.fronts&&(!p.layout||typeof p.fronts!=='object'||Object.keys(p.fronts).some(id=>!data.floors.some(f=>f.id===id&&f.front)||!validFront(p.fronts[id]))))return null
  for(const f of resizeGrounds(data.floors,p.fronts)){
    const rows:Item[]=p.blocks[f.id]??[]
    if(!Array.isArray(rows)||rows.length>data.features.limit||rows.some(i=>!permittedItem(i,data.library))||new Set(rows.map(i=>i.id)).size!==rows.length||rows.some(i=>check(f,i,rows)))return null
    blocks[f.id]=rows
  }
  return {...(p.fronts?{fronts:p.fronts}:{}),...(p.layout==='wkly-real-1'?{layout:'wkly-real-1' as const}:{}),floor:p.floor,title:p.title,intent:p.intent,flow:p.flow,blocks,revision:1}
 }catch{return null}
}

export function transfer(data:Studio,to:Floor,source:Item[]):Item[]{
 if(source.length>data.features.limit||!data.floors.some(f=>f.id===to.id))throw Error('공간과 수량을 확인하세요.')
 const dest:Item[]=[]
 for(const [n,original] of source.entries()){
   if(original.h>to.maxH)throw Error('집기 높이가 선택한 층의 제한을 넘습니다. 높이를 먼저 조정하세요.')
   const anchor=data.examples[to.id].find(i=>i.k===original.k)
   const next=findSpot(to,{...original,id:to.id+'-copy-'+n,x:anchor?.x??to.width*to.scale/2,y:anchor?.y??to.height*to.scale/2},dest)
   if(!next)throw Error('모든 집기가 들어가지 않아 가져오지 않았습니다. 수량과 크기를 조정하세요.')
   dest.push(next)
 }
 return dest
}
