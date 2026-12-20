import {Suspense,lazy,useEffect,useRef,useState} from 'react'
import {ArrowUpRight,ChevronRight,Ruler,Minus,Plus,X,BookOpen,FolderOpen,RotateCcw,ArrowRight,MapPin} from 'lucide-react'
import {FloorSelect,Gallery} from './catalog'
import {facades} from './places'
import {cases} from './archive'
import {Plan,original as drawing} from './plan'
import {CasePhoto} from './photos'
import {stories,parseStart,arrangement,editorial} from './brief'
import {venueUrl,caseUrl,check,size,type Item,type Kind,type Project,type Floor} from './geometry'
import type {Studio} from './service'
import {restore,roomProject} from './client'
import './home.css'

const Ad=lazy(()=>import('./outdoor'))
const Three=lazy(()=>import('./view'))
type Props={data:Studio;prefix:string;start:(p:Project)=>void;hash:string}
function savedPlans(prefix:string,data:Studio){
 const plans:{id:string;name:string;place:string;count:number}[]=[]
 try{
  for(let n=0;n<localStorage.length;n++){
   const key=localStorage.key(n)
   if(!key?.startsWith(prefix+'-draft-'))continue
   const id=key.slice(prefix.length+7)
   if(!/^[a-f0-9-]{36}$/.test(id))continue
   const saved=restore(localStorage.getItem(key),data)
   if(!saved)continue
   const p=saved.project
   const f=saved.data.floors.find(x=>x.id===p.floor)!
   plans.push({id,name:p.title||'제목 없는 기획안',place:f.venue+' '+f.name,count:p.blocks[p.floor].length})
  }
 }catch{/* Storage may be disabled. */}
 return plans.reverse()
}
function cached(key:string){
 try{return sessionStorage.getItem(key)||''}catch{return ''}
}
export function Home({data,prefix,start,hash}:Props){
 const key=prefix+'-basket', incoming=hash.startsWith('#pick?')
 const [init]=useState(()=>{
   const saved=parseStart(incoming?hash:cached(key),data)
   const direct=stories.find(t=>hash==='#space/'+t.floor)
   return direct?{...saved,topic:direct,floor:data.floors.find(f=>f.id===direct.floor)!}:saved
 })
 const available=stories.filter(s=>data.floors.some(f=>f.id===s.floor))
 const [s,topic]=useState(init.topic),[bag,setBag]=useState(init.picks),[target,setTarget]=useState(init.floor)
 const f=data.floors.find(x=>x.id===s.floor)!
 const [gallery,browse]=useState(hash==='#spaces')
 const [outdoor,ads]=useState<Floor|null>(hash==='#outdoor'?f:null)
 function empty(floor:Floor){
    start({...editorial(data,s,floor,[]),title:floor.venue+' 팝업 기획안',flow:floor.flow,intent:'공간에 맞는 체험 동선과 상품 진열을 기획합니다.'})
 }
 const [point,select]=useState(0),[mode,view]=useState('원본 도면')
 const seed=()=>arrangement(data,f,s.steps.map(a=>a[0]))
 const previews=useRef<Record<string,Item[]>>({})
 const [rows,place]=useState<Item[]>(seed)
 const [drag,show]=useState<Item|null>(null),moving=useRef<Item|null>(null)
 const [message,warn]=useState(''),[modal,setModal]=useState<'bag'|'saved'|'room'|''>(incoming?'bag':hash==='#room'?'room':hash==='#saved'?'saved':'')
 const [plans,list]=useState(()=>savedPlans(prefix,data))
 const [deleting,ask]=useState('')
 const [previous]=useState(()=>{try{return !!restore(localStorage.getItem(prefix),data)}catch{return false}})
 const dialog=useRef<HTMLDialogElement>(null)
 const display=drag?rows.map(i=>i.id===drag.id?drag:i):rows
 const trouble=drag?check(f,drag,rows):''
 const model=(k:Kind)=>data.library.find(m=>m.k===k)!
 const label=(k:Kind)=>s.steps.find(r=>r[0]===k)?.[1]||model(k).desc
 const cap=data.features.limit
 useEffect(()=>{
   const q=new URLSearchParams({topic:s.id,floor:target.id,items:bag.join(',')})
   try{sessionStorage.setItem(key,'#pick?'+q)}catch{/* Browsing continues in memory. */}
 },[key,s,target,bag])
 useEffect(()=>{
   if(modal)dialog.current?.showModal()
   else dialog.current?.close()
   ask('');warn('')
 },[modal])
 function switchTopic(next:typeof s){
   if(next===s)return
   const floor=data.floors.find(x=>x.id===next.floor)!
   previews.current[s.id]=rows
   topic(next);setTarget(floor);place(previews.current[next.id]||arrangement(data,floor,next.steps.map(r=>r[0])))
   select(0);show(null);moving.current=null;warn('')
 }
 function change(k:Kind,n:number){
   warn('')
   if(n>0){
    if(bag.length>=cap){warn('이용 가능한 집기는 한 층에 '+cap+'개까지입니다.');return}
    setBag([...bag,k])
   }else setBag(bag.filter((_,i)=>i!==bag.lastIndexOf(k)))
 }
 function makeProject(){
   try{
     const items=arrangement(data,target,bag,target.id===f.id?rows:[])
     start(editorial(data,s,target,items))
   }catch(e){warn((e as Error).message)}
 }
 const actions={
   choose:(id:string)=>{const n=rows.findIndex(i=>i.id===id);if(n>=0)select(n);warn('')},
   move:(id:string,x:number,y:number)=>{
     const m=rows.find(i=>i.id===id);if(!m)return
     moving.current={...m,x:Math.round(x/10)*10,y:Math.round(y/10)*10};show(moving.current)
   },
   done:()=>{
     const i=moving.current;if(!i)return
     const msg=check(f,i,rows)
     if(msg)warn(msg+' · 이전 자리로 돌렸습니다.')
     else {place(rows.map(a=>a.id===i.id?i:a));warn('')}
     show(null);moving.current=null
   }
 }
 function remove(id:string){
   try{localStorage.removeItem(prefix+'-draft-'+id);list(savedPlans(prefix,data));ask('')}
   catch{warn('기기 저장 권한을 확인하세요.')}
 }
 const original=seed(),hasMoved=rows.some((i,n)=>i.x!==original[n].x||i.y!==original[n].y)
 const order=[...new Set(bag)].map(label)
 const sheetTitle=modal==='room'?'내 공간 크기 입력':modal==='saved'?'저장한 기획':'내 기획'
 return <main className="wk">
 <div className="ribbon"><div className="bound">
   <span><b>THE WKLY　/　</b>방문자 체험판</span>
   <div><a href="#web">홈페이지 체험판</a><a href="#studio">편집기 바로 열기</a><button onClick={()=>setModal('room')}><Ruler/>내 공간 입력</button></div>
 </div></div>
 <div className="mast"><div className="bound"><a className="brand" href="https://www.thewklyn.com/" target="_blank" rel="noreferrer" aria-label="더위클리 원문">WKLY<i>.</i></a>
  <nav><a href="https://www.thewklyn.com/POPUP-ITEMS" target="_blank" rel="noreferrer">팝업 아이템 <ArrowUpRight/></a><a href="https://www.thewklyn.com/space" target="_blank" rel="noreferrer">팝업 공간 소개 <ArrowUpRight/></a><b>팝업 기획실</b></nav>
  <div className="tools"><button onClick={()=>{list(savedPlans(prefix,data));setModal('saved')}}><FolderOpen/>저장한 기획<span>{plans.length}</span></button><button className="bag" onClick={()=>setModal('bag')}>내 기획 <span>{bag.length}</span></button></div>
 </div></div>
 <div className="bound">
  <div className="titleline"><h1>팝업 기획실</h1><div className="arts"><button className="tryAll" onClick={()=>{location.hash='test'}}>공간 사진 3D 테스트</button><button onClick={()=>{location.hash='tour'}}>실내외 전체 체험</button><button onClick={()=>{location.hash='items'}}>사진 3D · {cases.length.toLocaleString('ko-KR')}건</button><button onClick={()=>browse(true)}>전체 공간 {facades.length}곳</button><button onClick={()=>ads(f)}>옥외광고 시안</button></div><div className="filters"> {data.floors.filter(f=>available.some(t=>t.floor===f.id)).map(floor=>{
    const t=available.find(t=>t.floor===floor.id)!
    return <button key={t.id} onClick={()=>switchTopic(t)} aria-pressed={t.id===s.id}>{floor.venue} {floor.name}<small>{t.label}</small></button>
  })}</div></div>
  <article className="feature">
   <div className="intro">
    <strong><a href={venueUrl(f)} target="_blank" rel="noreferrer"><i/>{f.district} · {f.venue} {f.name}　/　{f.area} <ArrowUpRight/></a></strong>
    <h2>{s.heading}</h2><p>{s.intro}</p>
    <div className="caseStrip">{s.steps.map(([k],j)=><button key={k} aria-pressed={j===point} onClick={()=>{select(j);warn('')}}><CasePhoto model={model(k)}/><span>{j+1}　{model(k).name}</span></button>)}</div>
    <div className="cta"><button className="go" disabled={!!drag} onClick={()=>start(editorial(data,s,f,rows))}>이 배치로 시작하기 <ArrowRight/></button>
    <button className="room-link" onClick={()=>{location.hash='items/'+f.id}}>사진에서 직접 고르기 <Plus/></button></div>
    <small>편집기에서 현장 사진 합성, 실사 렌더, PDF 저장까지 해보세요.　<button className="emptyStart" onClick={()=>start({...editorial(data,s,f,[]),flow:f.flow})}>빈 도면으로 시작</button></small>
   </div>
   <div className="live">
    <div className="modes"><div className="switch">{(data.features.three?['원본 도면','2D','3D']:['원본 도면','2D']).map(m=><button key={m} aria-pressed={mode===m} onClick={()=>view(m)}>{m}</button>)}</div>
     <div>{hasMoved&&<button onClick={()=>{place(seed());warn('')}}><RotateCcw/>처음 배치</button>}<a className="bigger" href={drawing(f)} target="_blank" rel="noreferrer">도면 크게 보기 <ArrowUpRight/></a></div></div>
    {mode==='3D'?<Suspense fallback={<div className="pane loading">3D 공간 준비 중…</div>}><Three key={f.id} floor={f} items={display} actions={actions} active={rows[point].id}/></Suspense>
    :<div className="pane flat"><Plan floor={f} underlay={mode==='원본 도면'} onError={()=>{view('2D');warn('원본을 불러오지 못해 같은 공간의 2D 배치도를 표시합니다.')}} items={display} active={rows[point].id} {...actions}/></div>}
    <div className="pointer"><b>{point+1}</b><div aria-live="polite"><strong>{model(rows[point].k).name}　<small>{size(rows[point])} mm</small></strong>
    <p className={trouble||message?'warn':''}>{trouble||message||s.steps[point][2]}</p></div>
    <button onClick={()=>{select((point+1)%3);warn('')}}>다음 위치 <ChevronRight/></button></div>
   </div>
  </article>
  <div className="titleline sub"><h2>도면 속 아이템 사례</h2><small>사진은 다른 현장의 설치 사례입니다. 배치용 모형의 크기와 마감은 수정할 수 있습니다.</small></div>
  <div className="topics">{s.steps.map(([k,name,desc],j)=><article key={k} className={point===j?'hot':''}>
   <button className="step" aria-pressed={point===j} onClick={()=>{select(j);warn('');document.querySelector('.live')?.scrollIntoView({block:'nearest'})}}><b>{j+1}</b>{name}</button>
   <a className="caseCover" href={caseUrl(model(k))} target="_blank" rel="noreferrer"><CasePhoto model={model(k)}/><span>{model(k).brand} <ArrowUpRight/></span></a>
   <h3>{model(k).name}</h3><p>{desc}</p>
   <div><a href={caseUrl(model(k))} target="_blank" rel="noreferrer">사례 원문 <ArrowUpRight/></a>
   <button aria-pressed={bag.includes(k)} onClick={()=>bag.includes(k)?setBag(bag.filter(x=>x!==k)):change(k,1)}>{bag.includes(k)?'✓ 담았어요 · 빼기':'+ 내 기획에 담기'}</button></div>
  </article>)}</div>
  <div className="remark"><strong><MapPin/>공간을 고르기 전에</strong><p>{f.notes} <a target="_blank" href={venueUrl(f)} rel="noreferrer">이 공간의 도면·현장 사진 <ArrowUpRight/></a></p><button onClick={()=>{if(!bag.length)setBag(s.steps.map(r=>r[0]));setModal('bag')}}>다른 공간에 배치 <ArrowRight/></button></div>
  <footer>도면·사례 사진 출처　더위클리 스페이스 · 팝업 아이템<br/>별도 가입이 필요 없습니다. 기획안은 이 브라우저에만 저장되며 실제 대관이나 상담 신청은 전송되지 않습니다.</footer>
 </div>
 {gallery&&<Gallery floors={data.floors} choose={empty} close={()=>browse(false)} advert={v=>{browse(false);ads(v)}}/>}
 {outdoor&&<Suspense fallback={null}><Ad floor={outdoor} close={()=>ads(null)}/></Suspense>}
 {modal&&<dialog ref={dialog} className="wk-sheet" aria-label={sheetTitle} onCancel={()=>setModal('')}>
   <div className="sheet-title"><h2>{sheetTitle}</h2><button onClick={()=>setModal('')} aria-label="닫기"><X/></button></div>
   {modal==='room'?<form className="custom-form" onSubmit={e=>{
    e.preventDefault()
    const fd=new FormData(e.currentTarget)
    try{start(roomProject([Number(fd.get('width')),Number(fd.get('depth')),Number(fd.get('height'))]))}
    catch(e){warn((e as Error).message)}
   }}>
     <p>폭과 깊이, 천장까지 높이를 입력하면 2D 도면과 3D 공간이 함께 만들어집니다.</p>
     <div className="room-inputs">
      <label>폭 (mm)<input name="width" type="number" min="3000" max="20000" step="1" defaultValue="8000" required/></label>
      <label>깊이 (mm)<input name="depth" type="number" min="3000" max="20000" step="1" defaultValue="6000" required/></label>
      <label>층고 (mm)<input name="height" type="number" min="2000" max="6000" step="1" defaultValue="2800" required/></label>
     </div>
     <div className="note">폭과 깊이는 3~20 m, 층고는 2~6 m까지 설정할 수 있습니다. 직사각형 바닥에 출입구는 앞면 중앙으로 가정합니다.</div>
     {message&&<p className="warn" role="alert">{message}</p>}
     <button className="go" type="submit">빈 공간에 집기 놓기 <ArrowRight/></button>
   </form>:modal==='saved'?<>
    <p>이 기기의 현재 브라우저에 저장된 작업입니다. 브라우저 데이터를 삭제하면 작업도 지워집니다. <a href="#studio">기본 편집기 열기</a> {previous&&<a href="#previous">이전 편집기 작업 열기</a>}</p>
    {!plans.length&&<div className="note">‘이 배치로 시작하기’를 누르면 여기에 새 기획안이 저장됩니다.</div>}
    {plans.map(p=><div className="record" key={p.id}><a href={'#draft/'+p.id}><b>{p.name}</b><small>{p.place}　/　현재 층 {p.count}개</small></a>
      {deleting===p.id?<div><button onClick={()=>ask('')}>취소</button><button className="warn" onClick={()=>remove(p.id)}>이 기기에서 삭제</button></div>:<button onClick={()=>ask(p.id)}>삭제</button>}</div>)}
    {message&&<p className="warn">{message}</p>}
   </>:<>
    <p>공간을 선택하고 사진 옆의 +를 누르세요. 선택한 집기 모형을 도면의 빈자리에 배치합니다.</p>
    <h3>공간 선택</h3><FloorSelect floors={data.floors} value={target} change={f=>{setTarget(f);warn('')}}/><div className="dest">{data.floors.slice(0,3).map(floor=><button key={floor.id} aria-pressed={target.id===floor.id} onClick={()=>{setTarget(floor);warn('')}}>{floor.venue} {floor.name}</button>)}</div>
    <div className="shelf-title"><h3>아이템 · {bag.length}개</h3><button onClick={()=>{setBag(s.steps.map(v=>v[0]));warn('')}}><BookOpen/>추천 3개로 채우기</button></div>
    <button onClick={()=>{location.hash='items/'+target.id}}>전체 사진 3D로 새 기획 만들기</button><p>지금 선택한 집기를 함께 쓰려면 아래에서 편집기를 연 뒤 ‘사진 3D’를 누르세요.</p>
    {data.library.filter(m=>!m.photo||bag.includes(m.k)).map(m=>{
     const n=bag.filter(k=>k===m.k).length
     return <div className="quantity" key={m.k}><a target="_blank" href={caseUrl(m)} rel="noreferrer"><CasePhoto model={m}/><span>{m.name}<small>{m.brand}</small></span><ArrowUpRight/></a>
       <small>{size(m)} mm</small>
       <div><button disabled={!n} aria-label={m.name+' 빼기'} onClick={()=>change(m.k,-1)}><Minus/></button><b>{n}</b><button aria-label={m.name+' 추가'} disabled={bag.length>=cap} onClick={()=>change(m.k,1)}><Plus/></button></div>
     </div>
    })}
    <div className="note"><b>기획 요약　·　{target.venue} {target.name}　/　{s.label}</b><p>{order.join(' → ')||'사용할 아이템을 선택하세요.'}</p><small>각 위치와 기획 문구는 편집기에서 수정할 수 있습니다.</small></div>
    <div className="bottom">{message&&<p className="warn" role="alert">{message}</p>}<button className="go" onClick={makeProject} disabled={!bag.length}>선택한 {bag.length}개로 편집하기 <ArrowRight/></button></div>
   </>}
 </dialog>}
 </main>
}
