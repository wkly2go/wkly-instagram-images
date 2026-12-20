import {lazy,Suspense,useMemo} from 'react'
import {byPost,editions,edition} from './editions'
import {useEffect,useRef,useState,type PointerEvent} from 'react'
import {ArrowUpRight,ChevronLeft,ChevronRight,Plus,Box,Search,Rotate3D} from 'lucide-react'
import {cases,byKind,dimensions,frame,type Capture} from './archive'
import {refresh,type useCasesLive} from './live'
import {Layer,FloorSelect} from './catalog'
import {caseUrl,item,numbers,type Crop,type Floor,type Item} from './geometry'
import {CasePhoto} from './photos'
import {FormControls} from './formControls'
import {guideSize} from './shape'
import {infer} from './infer'
import {loadPhotos,surface} from './surfaces'
import Turntable from './turntable'
import './items.css'

const Preview=lazy(()=>import('./onsite'))
const recommended=[175262982,175262968,175262958,175262950,175262932,175262994,175262977,175262962,175262986,175262965,175262946,175262949,175263013,175263008]
const archive=[...recommended.flatMap(id=>cases.filter(c=>c.post===id)),...cases.filter(c=>c.part>=0&&!recommended.includes(c.post))]
const curated=editions.flatMap(e=>byKind.get(`case-${e.post}`)||[])
const categories=()=>Array.from(new Set(['VMD','인포데스크','사인물','포토스팟','이벤트존','굿즈&기프트','외부파사드','옥외광고',...cases.map(m=>m.group)]))
const norm=(v:string)=>v.toLowerCase().normalize('NFC').replace(/[\s·&+_-]/g,'')
const pageSize=20
type Props={live:ReturnType<typeof useCasesLive>;floor:Floor;options?:Floor[];post?:number;edit?:Item;apply:(i:Item,f:Floor)=>string;close:()=>void}

function Original({model,source,adjust}:{model:Capture;source:Item;adjust:(value?:Crop)=>void}){
 const start=useRef<number[]>(),[draft,set]=useState<Crop>()
 function xy(e:PointerEvent){
   const rect=e.currentTarget.getBoundingClientRect()
   const to=(x:number)=>Math.min(128,Math.max(0,Math.round(128*x)))
   return [to((e.clientX-rect.x)/rect.width),to((e.clientY-rect.y)/rect.height)]
 }
 function rect(e:PointerEvent):Crop{
   const [x,y]=xy(e),[a,b]=start.current!
   return [Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)]
 }
 const selection=draft||source.crop||(!edition(source,model.post)?model.box:undefined)
 return <div className="maskOriginal" style={{width:'min(100%, calc(var(--stage) * '+model.aspect+'))',aspectRatio:model.aspect}}
   onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);start.current=xy(e);set(rect(e))}}
   onPointerMove={e=>{if(start.current)set(rect(e))}}
   onPointerCancel={()=>{start.current=undefined;set(undefined)}}
   onPointerUp={e=>{if(start.current){
     const r=rect(e);if(r[2]-r[0]>=8&&r[3]-r[1]>=8)adjust(r)
     start.current=undefined;set(undefined)
   }}}>
   <CasePhoto model={model}/>
   {selection&&<span className={draft||source.crop?'manual':''} style={{left:selection[0]/1.28+'%',top:selection[1]/1.28+'%',width:(selection[2]-selection[0])/1.28+'%',height:(selection[3]-selection[1])/1.28+'%'}}/>}
 </div>
}
export default function ItemGallery({live,floor,options,post,edit,apply,close}:Props){
 const [site,onSite]=useState(false)
 const [featured,mode]=useState(!edit&&(!post||byPost.has(post)))
 const entries=featured?curated:[...cases.filter(c=>c.part<0),...archive]
 const groups=categories()
 const first=(edit?byKind.get(edit.k):cases.find(c=>c.post===post))||entries[0]
 const [target,choose]=useState(floor),[group,filter]=useState(''),[q,query]=useState('')
 const [page,change]=useState(()=>Math.max(0,Math.floor(entries.indexOf(first)/pageSize))),[model,select]=useState(first)
 const [source,update]=useState<Item>(edit||item(first,'suggestion',0,0))
 const previewItems=useMemo(()=>[source],[source])
 const [message,note]=useState(''),[ready,finish]=useState(''),[attempt,retry]=useState(0)
 const [focus,show]=useState(!!post||!!edit)
 const scroller=useRef<HTMLDivElement>(null)
 const words=q.trim().split(/\s+/).map(norm)
 const results=entries.filter(c=>(!group||group===c.group)&&words.every(w=>norm(c.brand+c.group+c.post+(byPost.get(c.post)?.title||'')).includes(w)))
 const pages=Math.max(1,Math.ceil(results.length/pageSize))
 const jump=(n:number)=>{change(n);scroller.current?.scrollTo(0,0)}
 function inspect(m:Capture){
   if(model!==m){select(m);update(item(m,'suggestion',0,0));note('')}
   show(true)
 }
 useEffect(()=>{
   let live=true
   finish('')
   loadPhotos([source]).then(ok=>{
     if(!live)return
     finish(model.k);note(ok?'':'사진을 읽지 못해 선택한 마감으로 표시합니다.')
   }).catch(()=>{if(live)note('입체 데이터를 열 수 없습니다. 연결을 확인하세요.')})
   return ()=>{live=false}
 },[model,attempt])
 function adjust(crop?:Crop){
   note('')
   update({...source,crop,round:undefined,relief:undefined,...(!crop&&guideSize(model.post)||dimensions(model.group,model.aspect,crop||model.box))})
 }
 function chooseGroup(t:string){
   filter(t);jump(0)
   const next=entries.find(c=>(!t||c.group===t)&&words.every(w=>norm(c.brand+c.group+c.post+(byPost.get(c.post)?.title||'')).includes(w)))
   if(next&&group!==t&&featured){select(next);update(item(next,'suggestion',0,0));note('')}
 }
 const design=edition(source,model.post)
 const loaded=ready===model.k
 const type=loaded?infer(source,model,surface(model.k)).shape:undefined
 const add=()=>{
   const x=target.width*target.scale/2,y=target.height*target.scale/2
   note(apply(edit?source:{...source,x,y},target))
 }
 const detail=<section className="caseDetail">
  <div className="caseName"><button className="phones" onClick={()=>show(false)}><ChevronLeft/>목록</button><div><small>{design&&design.title+' · '}{model.group}　/　{model.post}</small><h2>{model.brand}</h2></div>
   {!!model.post&&<a href={caseUrl(model)} target="_blank" rel="noreferrer">원문 <ArrowUpRight/></a>}</div>
  <div className="comparePair">
    <div className="modelPane"><b>사례 사진</b><Original key={model.k} model={model} source={source} adjust={adjust}/></div>
    <div className="modelPane turnPane"><b>360° 입체 모형</b>{loaded?<Turntable source={source.w*source.h*source.d&&Math.max(source.w,source.d,source.h)<=6000?source:item(model,'preview',0,0)}/>:<p role="status">{message||'3D 모형 준비 중…'}</p>}</div>
  </div>
  <div className="caseTips"><span>사진에서 드래그해 영역 선택</span><span><Rotate3D/>드래그로 회전 · 휠로 확대</span></div>
  {loaded&&<FormControls value={source} change={update}/>}
  <div className="caseControls">
   <div className="caseButtons">
    <button className={!source.crop?'on':''} onClick={()=>{if(byPost.has(model.post)){update({...source,...guideSize(model.post),crop:undefined,form:undefined,round:undefined,relief:undefined,plain:false,noPrint:false})}else adjust()}}>{byPost.has(model.post)?'대표 모델 복원':model.box?'자동 윤곽':'기본 범위'}</button>
    <button className={source.crop?.join()===frame.join()?'on':''} onClick={()=>adjust(frame)}>사진 전체</button>
   </div>
   {(!design||design.retain)&&(type==='sculpt'||type==='spin'||type==='kiosk'||type==='cup')&&<label>{type==='kiosk'?'경사':type==='cup'?'손잡이 굵기':'깊이 반영'}<input aria-label="입체감" type="range" min={0} max={100} value={source.relief??65} onChange={e=>update({...source,relief:+e.target.value})}/><span>{source.relief??65}</span></label>}
  </div>
  <div className="measurements"><strong>예상 규격<small>mm</small></strong>
    {(['w','d','h'] as const).map((s,j)=><label key={model.k+s}>{['폭','깊이','높이'][j]}<input type="number" min={100} max={6000} step={10} value={source[s]||''} onChange={e=>update({...source,[s]:Math.round(+e.target.value)})} onBlur={()=>update({...source,[s]:Math.min(6000,Math.max(100,source[s]))})}/></label>)}
  </div>
  <p className="caseInfo">{design?'사례 사진에서 인쇄면을 맞춘 기획용 모델입니다.':source.crop?'선택 영역을 기준으로 다시 추정했습니다.':model.box?'사례 사진을 참고한 기획용 입체 모형입니다.':'윤곽 구분이 어려워 구조와 비례를 가정했습니다.'} 숨은 면·재료·규격은 추정값입니다. 제작과 공개 전 실측 및 권리 확인이 필요합니다.</p>
  {message&&<div role="alert" className="caseWarning">{message}{!surface(model.k)?.image&&<button onClick={()=>{note('');retry(attempt+1)}}>다시 시도</button>}</div>}
  <div className="placeModel">{options?<FloorSelect floors={options} value={target} change={choose}/>:<strong>{target.venue} · {target.name}</strong>}
    {options&&design&&<button className="previewPhoto" disabled={!loaded||[source.w,source.d,source.h].some(n=>n<100||n>6000)} onClick={()=>onSite(true)}>현장 사진 미리보기</button>}
    <button className="primary" disabled={!loaded||[source.w,source.d,source.h].some(n=>n<100||n>6000)} onClick={add}><Plus/>{edit?'모형 수정 적용':'도면에 배치'}</button>
  </div>
 </section>
 const content=<div className={'caseLayout'+(edit?' onlyDetail':focus?' hasFocus':'')}>
 {!edit&&<section className="caseCatalog">
   <div className="selectionMode">{[true,false].map(v=><button key={String(v)} aria-pressed={featured===v} onClick={()=>{
     if(featured===v)return
     mode(v);filter('');query('');jump(0)
     if(v&&!byPost.has(model.post)){select(curated[0]);update(item(curated[0],'suggestion',0,0));note('')}
   }}>{v?'대표 모델 '+curated.length+' · 이미지 적용':'전체 아이템 '+numbers(cases.length)}</button>)}</div>
   <div className="caseSearch"><Search/><input type="search" placeholder="브랜드, 종류, 게시물 번호 검색" aria-label="아이템 사례 검색" value={q} onChange={e=>{query(e.target.value);jump(0)}}/><strong>{numbers(results.length)}건</strong></div>
   <div className={'feedStatus'+(live.warning?' warn':'')} role="status">
    <span>{live.label}{live.added>0?' · 새 모형 '+live.added+'건':''}</span>
    <button onClick={()=>void refresh()} disabled={live.busy} title="30초마다 자동 확인">지금 확인</button>
   </div>
   <div className="caseFilters">{['',...groups].map(t=><button key={t} aria-pressed={t===group} onClick={()=>chooseGroup(t)}>{t||'전체'}</button>)}</div>
   <div ref={scroller} className="caseList">{results.slice(page*pageSize,(page+1)*pageSize).map(c=>
     <button key={c.post} title={c.brand+' · '+c.post} aria-label={c.brand+' '+c.group+' '+c.post} aria-pressed={model===c} onClick={()=>inspect(c)}>
       <div><CasePhoto model={c}/>{c.part<0&&<i>신규</i>}<strong>{c.group}</strong></div><span>{featured?byPost.get(c.post)?.title:c.brand}</span></button>)}
    {!results.length&&<p>검색 결과가 없습니다. <button onClick={()=>{query('');filter('');jump(0)}}>전체 보기</button></p>}
   </div>
   <div className="caseNav"><button onClick={()=>jump(0)} disabled={!page}>처음</button><button aria-label="이전 사례" onClick={()=>jump(page-1)} disabled={!page}><ChevronLeft/></button>
     <span>{page+1} / {pages}</span><button aria-label="다음 사례" onClick={()=>jump(page+1)} disabled={page+1>=pages}><ChevronRight/></button>
     <button onClick={()=>jump(pages-1)} disabled={page+1>=pages}>마지막</button></div>
 </section>}{detail}</div>
 if(!options)return <Layer title={edit?'사진 모형 수정':'아이템 사례 '+numbers(cases.length)+'건 · 사진 3D'} close={close}>{content}</Layer>
 return <div className="caseFull"><header><button onClick={close}><ChevronLeft/>기획실 홈</button><div className="word"><b>THE WKLY<span>.</span></b><em>팝업 기획실</em></div><a className="toTour" href="#tour">실내외 전체 체험</a><h1><Box/>아이템 3D 모델</h1></header>{content}{site&&<Suspense fallback={<div role="status">현장 사진 준비 중…</div>}><Preview floor={target} items={previewItems} active={source.id} close={()=>onSite(false)}/></Suspense>}</div>
}
