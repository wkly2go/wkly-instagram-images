import {resizeGrounds} from './grounds.ts'
import {workspace,type Studio} from './service.ts'
import {readProject} from './brief.ts'
import {validRoom} from './venues.ts'
import type {Project, Room} from './geometry.ts'

export function roomProject(room:Room):Project{
 const f=workspace(room).floors[0]
 return {revision:1,title:'나의 팝업 기획안',intent:'방문자가 제품을 직접 만져보고 비교할 수 있는 공간을 만듭니다.',flow:f.flow,floor:f.id,blocks:{room:[]},room}
}
export function restore(raw:string|null,defaults:Studio):{data:Studio;project:Project}|null{
 if(!raw)return null
 try{
   const {room,layout}=JSON.parse(raw)
   if(layout!==undefined&&(layout!=='wkly-real-1'||room))return null
   if(room!==undefined&&!validRoom(room))return null
   const data=room?workspace(room):layout==='wkly-real-1'?defaults:workspace(undefined,true)
   const project=readProject(raw,data)
   return project?{data:{...data,floors:resizeGrounds(data.floors,project.fronts)},project:room?{...project,room}:project}:null
 }catch{return null}
}
