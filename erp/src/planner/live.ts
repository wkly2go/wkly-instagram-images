import {useEffect,useSyncExternalStore} from 'react'
import {addCases,byKind} from './archive'
import {listed,processed,type Listed,type Processed} from './watch'

const key='wkly-popup-models-v1'
let recent:Processed[]=[]
try{
 const raw=JSON.parse(localStorage.getItem(key)||'[]')
 if(Array.isArray(raw)){
   recent=raw.slice(0,100).filter(processed)
   addCases(recent)
 }
}catch{/* Saved geometry is optional. */}
const observers=new Set<()=>void>()
let state={label:'새 사진 확인 중',busy:false,added:0,warning:false}
function notify(label:string,busy:boolean,warning=false,delta=0){
 state={label,busy,warning,added:state.added+delta}
 observers.forEach(fn=>fn())
}
const subscribe=(fn:()=>void)=>{observers.add(fn);return ()=>{observers.delete(fn)}}
const snapshot=()=>state
const known=(id:number)=>byKind.has(`case-${id}`)
function include(items:Processed[]){
 const rows=items.filter(c=>processed(c)&&!known(c.post))
 const n=addCases(rows)
 if(n){
   recent=[...rows,...recent].slice(0,100)
   try{localStorage.setItem(key,JSON.stringify(recent))}catch{/* still works in memory */}
   notify('새 모형 '+n+'건 추가',true,false,n)
 }
}
async function pull(suffix:string){
 const res=await fetch('/api/popup-feed'+suffix,{signal:AbortSignal.timeout(26000),credentials:'omit',cache:'no-store',redirect:'error'})
 if(!res.ok)throw Error('feed')
 const feed=await res.json()
 if(feed.version!==1||!Array.isArray(feed.items))throw Error('schema')
 return feed
}
let lastModels=0
let generating=false
const queue=new Map<number,Listed>()
async function drain(){
 if(generating||document.hidden||!queue.size)return
 generating=true
 let missed=false
 try{
   const {modelNow}=await import('./early')
   for(const [post,c] of queue){
     if(document.hidden)break
     queue.delete(post)
     if(known(post))continue
     notify('새 사진 3D 변환 중 · '+(queue.size+1)+'건',state.busy)
     try{include([await modelNow(c)])}catch{missed=true}
   }
 }catch{missed=true}
 finally{
   generating=false
   const wait=missed||queue.size>0
   notify(wait?'클라우드 변환 대기 · 자동 재확인':'새 모형 반영 완료',false,wait)
 }
}
let scanning=false
export async function refresh(){
 if(scanning||document.hidden)return
 scanning=true
 if(!generating)notify('새 사진 확인 중',true)
 const central=Date.now()-lastModels>=58000
 try{
   const [board,models]=await Promise.allSettled([pull(''),central?pull('?models=1'):Promise.resolve(null)])
   if(models.status==='fulfilled'&&models.value){
     include(models.value.items)
     lastModels=Date.now()
   }
   if(board.status!=='fulfilled')throw Error('listing')
   const feed=board.value
   for(const c of feed.items.slice(0,384) as Listed[]){
     if(listed(c)&&!known(c.post))queue.set(c.post,c)
   }
   const when=new Date(feed.checked).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
   if(!generating)notify(feed.incomplete?'일부 사진 재확인 대기':'홈페이지 확인 '+when,false,!!feed.incomplete)
 }catch{if(!generating)notify('연결 재시도 중 · 저장 목록 표시',false,true)}
 finally{scanning=false;void drain()}
}
export function useCasesLive(){
 useEffect(()=>{
   void refresh()
   const t=window.setInterval(refresh,30000)
   document.addEventListener('visibilitychange',refresh)
   window.addEventListener('online',refresh)
   return ()=>{clearInterval(t);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh)}
 },[])
 return useSyncExternalStore(subscribe,snapshot)
}
