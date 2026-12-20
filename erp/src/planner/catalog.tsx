import {useEffect,useRef,useState,type ReactNode} from 'react'
import {X,Search,ArrowUpRight} from 'lucide-react'
import {asset,facades} from './places'
import {venueUrl,type Floor} from './geometry'

export function Layer({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[])
 return <dialog className="experience" ref={dialog} aria-label={title} onCancel={close}>
  <div className="xpTitle"><h2>{title}</h2><button aria-label="창 닫기" onClick={close}><X/></button></div>
  {children}
 </dialog>
}

export function FloorSelect({floors,value,change}:{floors:Floor[];value:Floor;change:(f:Floor)=>void}){
 return <select aria-label="전체 공간과 층 선택" className="allSelect" value={value.id} onChange={e=>change(floors.find(f=>f.id===e.target.value)!)}>
  {facades.map(site=><optgroup label={site.district+' · '+site.venue} key={site.post}>
  {floors.filter(f=>f.post===site.post).map(f=><option key={f.id} value={f.id}>{site.venue} · {f.name}</option>)}</optgroup>)}
 </select>
}

export function Gallery({floors,choose,close,advert}:{floors:Floor[];choose:(f:Floor)=>void;close:()=>void;advert:(f:Floor)=>void}){
 const [q,search]=useState('')
 const sites=facades.filter(v=>(v.venue+v.district).toLowerCase().replaceAll(' ','').includes(q.trim().toLowerCase().replaceAll(' ','')))
 return <Layer title="더위클리 공간 전체 보기" close={close}>
  <div className="xpFind"><label><Search/><input type="search" value={q} placeholder="공간명이나 지역 검색" onChange={e=>search(e.target.value)}/></label>
  <b>{sites.length}곳 · 도면에서 시작할 층을 선택하세요</b></div>
  <div className="xpGrid">{sites.map(site=>{
    const group=floors.filter(f=>f.post===site.post)
    return <article key={site.post}>
     <button onClick={()=>choose(group[0])} className="venuePhoto"><img src={asset(site.photo)} alt={site.venue+' '+site.kind} loading="lazy"/><img src={asset(site.inside)} alt={site.venue+' 내부'} loading="lazy"/></button>
     <small>{site.district}　/　{group[0].approximate?'원문 기반 · 축척 추정':'도면 기준선 적용'}</small>
     <a href={venueUrl(group[0])} target="_blank" rel="noreferrer">{site.venue}<ArrowUpRight/></a>
     <div>{group.map(f=><button key={f.id} onClick={()=>choose(f)}>{f.name}</button>)}</div>
     <button className="linkAd" onClick={()=>advert(group[0])}>{site.kind} 광고 시안 →</button>
    </article>})}
    {!sites.length&&<p>일치하는 공간이 없습니다.</p>}
  </div>
 </Layer>
}
