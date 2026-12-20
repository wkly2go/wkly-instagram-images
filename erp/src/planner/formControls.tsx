import {edition} from './editions'
import {useState} from 'react'
import {Download} from 'lucide-react'
import {byKind} from './archive'
import {surface} from './surfaces'
import {infer} from './infer'
import {shapes,structure,type Shape} from './shape'
import {capture} from './capture'
import {clear} from './fixtures'
import type {Item} from './geometry'

export function FormControls({value,change}:{value:Item;change:(i:Item)=>void}){
 const m=byKind.get(value.k)!,d=surface(value.k),a=infer(value,m,d)
 const design=edition(value,m.post)
 const [saving,busy]=useState(false),[error,warn]=useState(false)
 async function save(){
   busy(true);warn(false)
   try{
     const {GLTFExporter}=await import('three/examples/jsm/exporters/GLTFExporter.js')
     const g=capture(value,true,false)
     try{
       g.name=shapes[a.shape]
       g.userData={sourcePost:m.post,structure:design?.title||a.shape,estimated:true,unit:'m'}
       const data=await new GLTFExporter().parseAsync(g,{binary:true,onlyVisible:true})
       if(!(data instanceof ArrayBuffer))throw Error('glb')
       const link=document.createElement('a')
       link.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}))
       link.download='WKLY-'+(m.post||'local')+'-'+a.shape+'.glb'
       link.click();setTimeout(()=>URL.revokeObjectURL(link.href),15000)
     }finally{clear(g)}
   }catch{warn(true)}finally{busy(false)}
 }
 const auto=infer({...value,form:undefined},m,d).shape
 return <div className="formStudy">
  <div>
   <label>입체 구조<select aria-label="구조 유형" value={value.form||''} onChange={e=>change({...value,form:(e.target.value||undefined) as Shape|undefined,relief:undefined})}>
     <option value="">{edition({...value,form:undefined},m.post)?.title||('자동 · '+shapes[auto])}</option>
     {Object.entries(shapes).map(([key,label])=><option value={key} key={key}>{label}</option>)}
   </select></label>
   {design&&<button disabled={!d?.image} aria-pressed={!value.plain&&!value.noPrint&&!!d?.image} onClick={()=>change({...value,plain:false,noPrint:!value.plain&&!value.noPrint})}>{!d?.image?'이미지 없음':value.plain||value.noPrint?'이미지 켜기':'이미지 끄기'}</button>}
   <button aria-pressed={!!value.plain} onClick={()=>change({...value,plain:!value.plain})}>{value.plain?'자동 마감 복원':'단색 마감'}</button>
   <button title="원본 이미지가 제외된 입체 파일" disabled={saving||!d||[value.w,value.h,value.d].some(n=>n<100||n>6000)} onClick={()=>void save()}><Download/>{saving?'저장 중':'GLB 저장'}</button>
  </div>
  {design?<p><b>대표 모델 · {design.title}</b>　GLB에는 사진을 포함하지 않습니다.</p>:<p><b>{a.basis}</b>　{structure[a.shape]}</p>}
  {error&&<span role="alert">입체 파일을 만들지 못했습니다. 다시 시도하세요.</span>}
 </div>
}
