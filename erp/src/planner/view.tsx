import {useLayoutEffect,useRef,useState} from 'react'
import {Box,Scan,Plus,Minus} from 'lucide-react'
import {loadPhotos} from './surfaces'
import {mount} from './scene'
import type {Floor,Item} from './geometry'
export default function View({floor,items,active,actions}:{floor:Floor;items:Item[];active:string;actions:ReturnType<Parameters<typeof mount>[2]>}){
 const canvas=useRef<HTMLCanvasElement>(null),ctrl=useRef<ReturnType<typeof mount>>(),handle=useRef(actions)
 const [full,set]=useState(false),[error,fail]=useState(false)
 handle.current=actions
 useLayoutEffect(()=>{
   try{ctrl.current=mount(canvas.current!,floor,()=>handle.current)}catch{fail(true)}
   return ()=>{ctrl.current?.dispose();ctrl.current=undefined}
 },[floor])
 useLayoutEffect(()=>{
   let live=true
   ctrl.current?.update(items,active)
   if(items.some(i=>i.k.startsWith('case-')))loadPhotos(items).then(()=>{if(live)ctrl.current?.update(items,active)}).catch(()=>{})
   return ()=>{live=false}
 },[floor,items,active])
 return <div className="pane depth">
   {error?<div className="help bad">이 기기에서 3D를 표시할 수 없습니다. 그래픽 가속을 확인하세요.</div>:<canvas aria-label="3D 공간 배치" ref={canvas}/>}
   <div className="corner"><span><Box/>3D</span><button onClick={()=>{ctrl.current?.walls(!full);set(!full)}}>{full?'낮은 벽':'높은 벽'}</button></div>
   <div className="zoom"><button title="확대" onClick={()=>ctrl.current?.zoom(1.25)}><Plus/></button><button title="축소" onClick={()=>ctrl.current?.zoom(.8)}><Minus/></button><button title="시점 복원" onClick={()=>ctrl.current?.home()}><Scan/></button></div>
   <div className="low">빈 바닥을 끌어 회전 · 휠로 확대</div>
 </div>
}
