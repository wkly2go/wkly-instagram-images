import {useState,type ReactNode} from 'react'
import type {Model} from './geometry'

export function CasePhoto({model:m,children}:{model:Model;children?:ReactNode}){
 const [failed,fail]=useState('')
 if(failed===m.img)return <>{children||<span className="missingPhoto">사진은 사례 원문에서 확인하세요</span>}</>
 return <img className="casePhoto" crossOrigin="anonymous" src={m.photo||'https://cdn.imweb.me/thumbnail/20261025/'+m.img+'.jpg'}
  alt={m.brand+' · '+m.name+' 참고 사진'} referrerPolicy="no-referrer" draggable={false}
  onError={()=>fail(m.img)}/>
}
