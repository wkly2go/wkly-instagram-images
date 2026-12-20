import {check,permittedItem,summary,type Item,type Room} from './geometry.ts'
import {custom,floors,models,sample} from './venues.ts'

import {library} from './archive.ts'
import {previousFloors,previousItems} from './legacy.ts'

export type RequestPlan={id:string;items:Item[]}
export function workspace(room?:Room,legacy=false){
 const spaces=room?[custom(room)]:legacy?previousFloors:floors
 const examples:Record<string,Item[]>={}
 for(const f of spaces)examples[f.id]=legacy?previousItems(f,models):sample(f)
 return {features:{label:'방문자 체험',limit:36,three:true,export:true},floors:spaces,library,examples}
}
export type Studio=ReturnType<typeof workspace>
export function manifest(data:Studio,rows:RequestPlan[]){
 if(!rows.length||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('층 선택을 확인하세요.')
 const result=rows.map(row=>{
   const f=data.floors.find(s=>s.id===row.id)
   if(!f||f.post!==data.floors.find(s=>s.id===rows[0].id)?.post)throw Error('같은 공간의 층을 선택하세요.')
   if(row.items.length>data.features.limit||row.items.some(i=>!permittedItem(i,data.library))||new Set(row.items.map(i=>i.id)).size!==row.items.length)throw Error('집기 수량과 규격을 확인하세요.')
   if(row.items.some(i=>check(f,i,row.items)))throw Error('집기의 위치와 간격을 확인하세요.')
   return {id:f.id,quantities:summary(row.items,data.library)}
 })
 if(!result.some(r=>r.quantities.length))throw Error('집기를 배치한 후 다시 시도하세요.')
 return result
}
