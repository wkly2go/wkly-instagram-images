import {useEffect,useState} from 'react'
import {combineCases,isCard,maxSourcePages,refreshCases,type Card} from './gallery'
import {catalogPages} from './selection'
const bundled=combineCases(catalogPages)
const cacheName='arterior-photo-index-2-'+bundled.length+'-'+bundled.at(-1)?.post
const local=location.protocol==='file:' || 'studioModelData' in globalThis

function saved(){
 if(!local)try{
   const v=JSON.parse(localStorage.getItem(cacheName)??'null')
   if(v&&Array.isArray(v.cards)&&v.cards.length>0&&v.cards.length<=maxSourcePages*60&&v.cards.every(isCard)&&Number.isFinite(v.time)){
     return {cards:combineCases([v.cards]),time:Number(v.time)}
   }
 }catch{ /* local storage is optional */ }
 return {cards:bundled,time:0}
}
export function useCases(){
 const [initial]=useState(saved)
 const [cards,list]=useState<Card[]>(initial.cards),[status,note]=useState('저장된 사례 목록')
 const [generation,bump]=useState(0),[working,busy]=useState(false)
 useEffect(()=>{
   if(local)return
   const full=generation>0
   if(!full&&Date.now()-initial.time<15*60*1000){note('최근 확인한 사례');return}
   const ctrl=new AbortController()
   busy(true)
   refreshCases(initial.cards,async page=>{
      if(ctrl.signal.aborted)throw Error()
      note(full?'목록 갱신 중 · 원본 '+page+'쪽':'새 사례 확인 중')
      const r=await fetch('/api/studio-photos?page='+page,{signal:ctrl.signal,credentials:'omit'})
      if(!r.ok)throw Error()
      return r.json()
   },full).then(next=>{
      if(ctrl.signal.aborted)return
      list(next);note(full?'전체 목록 갱신 완료':'새 사례 확인 완료')
      try{localStorage.setItem(cacheName,JSON.stringify({time:Date.now(),cards:next}))}catch{ /* continue in memory */ }
   }).catch(()=>{if(!ctrl.signal.aborted)note('갱신 실패 · 기존 목록 사용 중')})
     .finally(()=>{if(!ctrl.signal.aborted)busy(false)})
   return ()=>ctrl.abort()
 },[generation,initial])
 return {cards,status,working,refresh:local?undefined:()=>bump(n=>n+1)}
}
