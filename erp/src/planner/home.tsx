import {Suspense,lazy,useEffect,useRef,useState} from 'react'
import {ArrowUpRight,ChevronRight,LogOut,Minus,Plus,X,BookOpen,FolderOpen,RotateCcw,ArrowRight,MapPin} from 'lucide-react'
import {Plan} from './plan'
import {stories,parseStart,arrangement,editorial,readProject} from './brief'
import {venueUrl,caseUrl,check,size,type Item,type Kind,type Project} from './geometry'
import type {Studio} from './service'
import './home.css'

const Three=lazy(()=>import('./view'))
type Props={data:Studio;prefix:string;start:(p:Project)=>void;exit:()=>void;hash:string}
function savedPlans(prefix:string,data:Studio){
 const plans:{id:string;name:string;place:string;count:number}[]=[]
 try{
  for(let n=0;n<localStorage.length;n++){
   const key=localStorage.key(n)
   if(!key?.startsWith(prefix+'-draft-'))continue
   const id=key.slice(prefix.length+7)
   if(!/^[a-f0-9-]{36}$/.test(id))continue
   const p=readProject(localStorage.getItem(key),data)
   if(!p)continue
   const f=data.floors.find(x=>x.id===p.floor)!
   plans.push({id,name:p.title||'제목 없는 기획안',place:f.venue+' '+f.name,count:p.blocks[p.floor].length})
  }
 }catch{/* Storage may be disabled. */}
 return plans.reverse()
}
function cached(key:string){
 try{return sessionStorage.getItem(key)||''}catch{return ''}
}
export function Home({data,prefix,start,exit,hash}:Props){
 const key=prefix+'-basket', incoming=hash.startsWith('#pick?')
 const [init]=useState(()=>parseStart(incoming?hash:cached(key),data))
 const available=stories.filter(s=>data.floors.some(f=>f.id===s.floor))
 const [s,topic]=useState(init.topic),[bag,setBag]=useState(init.picks),[target,setTarget]=useState(init.floor)
 const f=data.floors.find(x=>x.id===s.floor)!
 const [point,select]=useState(0),[mode,view]=useState(data.features.three?'3D':'2D')
 const seed=()=>arrangement(data,f,s.steps.map(a=>a[0]))
 const previews=useRef<Record<string,Item[]>>({})
 const [rows,place]=useState<Item[]>(seed)
 const [drag,show]=useState<Item|null>(null),moving=useRef<Item|null>(null)
 const [message,warn]=useState(''),[modal,setModal]=useState<'bag'|'saved'|''>(incoming?'bag':'')
 const [plans,list]=useState(()=>savedPlans(prefix,data))
 const [deleting,ask]=useState('')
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
 return <main className="wk">
 <div className="ribbon"><div className="bound">
   <span><b>THE WKLY　/　</b>홈페이지 공개 전 · {data.features.label}</span>
   <div><a href="#studio">기존 편집기</a><button onClick={exit}><LogOut/>로그아웃</button></div>
 </div></div>
 <div className="mast"><div className="bound"><a className="brand" href="https://www.thewklyn.com/" target="_blank" rel="noreferrer" aria-label="더위클리 원문">WKLY<i>.</i></a>
  <nav><a href="https://www.thewklyn.com/POPUP-ITEMS" target="_blank" rel="noreferrer">팝업 아이템 <ArrowUpRight/></a><a href="https://www.thewklyn.com/space" target="_blank" rel="noreferrer">팝업 공간 소개 <ArrowUpRight/></a><b>팝업 기획실</b></nav>
  <div className="tools"><button onClick={()=>{list(savedPlans(prefix,data));setModal('saved')}}><FolderOpen/>저장한 기획<span>{plans.length}</span></button><button className="bag" onClick={()=>setModal('bag')}>내 기획 <span>{bag.length}</span></button></div>
 </div></div>
 <div className="bound">
  <div className="titleline"><h1>팝업 기획실 <em>HOW TO</em></h1><div className="filters">{available.map(t=><button key={t.id} onClick={()=>switchTopic(t)} aria-pressed={t.id===s.id}>{t.label}</button>)}</div></div>
  <article className="feature">
   <div className="intro">
    <strong><i/>{f.district} · {f.venue} {f.name}　/　{f.area}</strong>
    <h2>{s.heading}</h2><p>{s.intro}</p>
    <div className="cta"><button className="go" disabled={!!drag} onClick={()=>start(editorial(data,s,f,rows))}>이 배치로 시작하기 <ArrowRight/></button>
    <a href={venueUrl(f)} target="_blank" rel="noreferrer">공간 원문 <ArrowUpRight/></a></div>
    <small>현재 보이는 집기 {rows.length}개로 새 기획안을 엽니다. 직접 담은 집기로 시작하려면 ‘내 기획’을 누르세요.</small>
   </div>
   <div className="live">
    <div className="modes"><div className="switch">{(data.features.three?['2D','3D']:['2D']).map(m=><button key={m} aria-pressed={mode===m} onClick={()=>view(m)}>{m}</button>)}</div>
     <div>{hasMoved&&<button onClick={()=>{place(seed());warn('')}}><RotateCcw/>처음 배치</button>}<small>집기를 끌어 옮겨 보세요</small></div></div>
    {mode==='3D'?<Suspense fallback={<div className="pane loading">3D 공간 준비 중…</div>}><Three key={f.id} floor={f} items={display} actions={actions} active={rows[point].id}/></Suspense>
    :<div className="pane flat"><Plan floor={f} items={display} active={rows[point].id} {...actions} underlay={false} onError={()=>{}}/></div>}
    <div className="pointer"><b>{point+1}</b><div aria-live="polite"><strong>{model(rows[point].k).name}　<small>{size(rows[point])} mm</small></strong>
    <p className={trouble||message?'warn':''}>{trouble||message||s.steps[point][2]}</p></div>
    <button onClick={()=>{select((point+1)%3);warn('')}}>다음 위치 <ChevronRight/></button></div>
   </div>
  </article>
  <div className="titleline sub"><h2>손님이 걷는 순서대로 살펴보기</h2><small>기사 속 배치는 기획 예시입니다. 아이템 사례는 다른 현장의 참고 자료입니다.</small></div>
  <div className="topics">{s.steps.map(([k,name,desc],j)=><article key={k} className={point===j?'hot':''}>
   <button className="step" aria-pressed={point===j} onClick={()=>{select(j);warn('');document.querySelector('.live')?.scrollIntoView({block:'nearest'})}}><b>{j+1}</b>{name}</button>
   <h3>{model(k).name}</h3><p>{desc}</p>
   <div><a href={caseUrl(model(k))} target="_blank" rel="noreferrer">사례 원문 <ArrowUpRight/></a>
   <button aria-pressed={bag.includes(k)} onClick={()=>bag.includes(k)?setBag(bag.filter(x=>x!==k)):change(k,1)}>{bag.includes(k)?'✓ 담았어요 · 빼기':'+ 내 기획에 담기'}</button></div>
  </article>)}</div>
  <div className="remark"><strong><MapPin/>공간을 고르기 전에</strong><p>{f.notes} 공개 도면의 표기 치수로 환산한 배치입니다. 제작 전 현장 실측이 필요합니다.</p><button onClick={()=>{if(!bag.length)setBag(s.steps.map(r=>r[0]));setModal('bag')}}>다른 공간에 배치 <ArrowRight/></button></div>
  <footer>이 시험판에서는 기획안을 현재 브라우저에 저장합니다. 상담 신청이나 주문은 전송되지 않습니다.</footer>
 </div>
 <dialog ref={dialog} className="wk-sheet" aria-label={modal==='saved'?'저장한 기획':'내 기획'} onCancel={()=>setModal('')}>
   <div className="sheet-title"><h2>{modal==='saved'?'저장한 기획':'내 기획'}</h2><button onClick={()=>setModal('')} aria-label="닫기"><X/></button></div>
   {modal==='saved'?<>
    <p>이 브라우저에서 기사와 아이템으로 만든 기획안입니다. 이전 시험판에서 하던 작업은 <a href="#studio">기존 편집기</a>에서 열 수 있습니다.</p>
    {!plans.length&&<div className="note">‘이 배치로 시작하기’를 누르면 여기에 새 기획안이 저장됩니다.</div>}
    {plans.map(p=><div className="record" key={p.id}><a href={'#draft/'+p.id}><b>{p.name}</b><small>{p.place}　/　현재 층 {p.count}개</small></a>
      {deleting===p.id?<div><button onClick={()=>ask('')}>취소</button><button className="warn" onClick={()=>remove(p.id)}>이 기기에서 삭제</button></div>:<button onClick={()=>ask(p.id)}>삭제</button>}</div>)}
    {message&&<p className="warn">{message}</p>}
   </>:<>
    <p>기사에서 담은 아이템을 모았습니다. 공간과 수량을 고르면 도면의 빈자리에 배치합니다.</p>
    <h3>공간 선택</h3><div className="dest">{data.floors.map(floor=><button key={floor.id} aria-pressed={target.id===floor.id} onClick={()=>{setTarget(floor);warn('')}}>{floor.venue} {floor.name}</button>)}</div>
    <div className="shelf-title"><h3>아이템 · {bag.length}개</h3><button onClick={()=>{setBag(s.steps.map(v=>v[0]));warn('')}}><BookOpen/>이 기사 3개로 채우기</button></div>
    {data.library.map(m=>{
     const n=bag.filter(k=>k===m.k).length
     return <div className="quantity" key={m.k}><a target="_blank" href={caseUrl(m)} rel="noreferrer">{m.name}<ArrowUpRight/></a>
       <small>{size(m)} mm</small>
       <div><button disabled={!n} aria-label={m.name+' 빼기'} onClick={()=>change(m.k,-1)}><Minus/></button><b>{n}</b><button aria-label={m.name+' 추가'} disabled={bag.length>=cap} onClick={()=>change(m.k,1)}><Plus/></button></div>
     </div>
    })}
    <div className="note"><b>기획 요약　·　{target.venue} {target.name}　/　{s.label}</b><p>{order.join(' → ')||'사용할 아이템을 선택하세요.'}</p><small>각 위치와 기획 문구는 편집기에서 수정할 수 있습니다.</small></div>
    <div className="bottom">{message&&<p className="warn" role="alert">{message}</p>}<button className="go" onClick={makeProject} disabled={!bag.length}>선택한 {bag.length}개로 편집하기 <ArrowRight/></button></div>
   </>}
 </dialog>
 </main>
}
