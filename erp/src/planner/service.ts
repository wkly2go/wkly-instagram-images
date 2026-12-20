import {check,permittedItem,summary,type Item} from './geometry.ts'
import {floors,models,sample} from './venues.ts'
import {allowed,grants,plans,type Plan} from './policy.ts'
export type Feature='workspace'|'proposal'
export type RequestPlan={id:string;items:Item[]}
export function workspace(plan:Plan){
 const employee=plan==='staff',features=plans[plan]
 const spaces=floors.filter(f=>employee||(allowed(grants[f.id],'screen')&&allowed(grants[f.id],'adapt'))).map(f=>({...f,image:employee?f.image:undefined}))
 const library=models.map(m=>({...m,img:employee?m.img:''}))
 const examples:Record<string,Item[]>={}
 for(const f of spaces)examples[f.id]=sample(f).slice(0,features.limit)
 return {features,plan,floors:spaces,library,examples}
}
export type Studio=ReturnType<typeof workspace>
export function manifest(plan:Plan,rows:RequestPlan[]){
 const access=workspace(plan)
 if(!access.features.export)throw Error('forbidden')
 if(!Array.isArray(rows)||rows.length<1||rows.length>access.floors.length||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('floor')
 const result=rows.map(row=>{
   const f=access.floors.find(s=>s.id===row.id)
   if(!f||f.post!==access.floors.find(s=>s.id===rows[0].id)?.post||!Array.isArray(row.items)||row.items.length>access.features.limit||row.items.some(i=>!permittedItem(i,models)))throw Error('items')
   if(plan!=='staff'&&!allowed(grants[f.id],'document'))throw Error('document')
   if(new Set(row.items.map(i=>i.id)).size!==row.items.length)throw Error('duplicate')
   if(row.items.some(i=>check(f,i,row.items)))throw Error('clearance')
   // Only whitelisted identifiers, quantities and generic specifications.
   return {id:f.id,quantities:summary(row.items,models)}
 })
 if(!result.some(r=>r.quantities.length))throw Error('empty')
 return result
}
