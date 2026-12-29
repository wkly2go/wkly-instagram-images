import {origin,work} from './scope.mjs';
const mark=r=>(r.pc?'pc ':'mobile ')+r.url;
export function targets(plan,batch,part){
 const allowed=work(plan,part,'full'),table=new Map(allowed.map(r=>[mark(r),r])),seen=new Set(),todo=[];
 let legacy=0,review=0;
 for(const item of batch){
  const id=mark(item),row=table.get(id);
  if(!row||seen.has(id)||!Array.isArray(item.errors)||!Array.isArray(item.review))throw Error('Unknown or duplicate result');
  const u=new URL(row.url);
  if(u.origin!==origin||[...u.searchParams.keys()].some(k=>!['ln','category','topic','popup','bmode','idx','post'].includes(k))||u.searchParams.getAll('bmode').some(v=>v!=='view'))throw Error('Not a public page');
  seen.add(id);
  if(/^\/shop_view\/(?:1[3-9]|2[0-8])$/.test(u.pathname)&&item.dialog){legacy++;continue}
  if(item.review.length)review++;
  if(item.errors.length||item.review.includes('clipping'))todo.push({...row,sourceStatus:item.status,flags:[...item.errors,...item.review.filter(x=>x==='clipping')]});
 }
 return {todo,missing:allowed.length-seen.size,legacy,review};
}
export function resultFor(row,views){
 if(views.length!==2||views.some(v=>v.pass!==true||v.status!==200||v.errors?.length||
    v.traffic?.denied||v.deniedResource||v.limit||v.guard!==true))return 'unresolved';
 if(views.some(v=>v.session!=null)&&
    (views[0].session!==1||views[1].session!==2))return 'unresolved';
 // A translation cannot be measured when the original document was denied.
 // Keep the historic flags for traceability, but never use those as proof.
 if(row.sourceStatus!==200||row.flags.includes('HTTP')||row.flags.includes('navigation'))return 'notReproduced';
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 const proof=views.some(v=>row.flags.some(f=>
   f==='language'&&positive(v.translationRestored)||
   f==='overflow'&&positive(v.reflow)||
   f==='broken-image'&&positive(v.imageRestored)));
 return proof?'confirmedRecovery':'notReproduced';
}
