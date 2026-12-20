import {createRoot} from 'react-dom/client'
import {useState,useEffect,useRef,lazy,Suspense,type FormEvent} from 'react'
import {Box,ArrowUpRight,ChevronRight,MousePointer2,Copy,RotateCw,Trash2,Undo2,Redo2,FileDown,Layers,Save,Move,LogOut,MapPin,Plus,Scan,Check,X,LockKeyhole,BookOpen,LayoutGrid} from 'lucide-react'
import {client,request} from './client'
import {check,materials,size,item,findSpot,venueUrl,caseUrl,type Floor,type Item,type Project} from './geometry'
import type {Studio} from './service'
import {Plan} from './plan'
import './style.css'
import {Home} from './home'
import {readProject,transfer} from './brief'
const Preview=lazy(()=>import('./view'))
const Report=lazy(()=>import('./report'))
type Login={id:string;studio:Studio}
function Wordmark(){return <div className="word"><b>THE WKLY<span>.</span></b><em>팝업 기획실</em></div>}
function LoginPage(){
 const [login,set]=useState<Login>(),[err,fail]=useState(''),[waiting,wait]=useState(true)
 const authorize=async()=>{
  try{if((await client.auth.getSession()).data.session)set(await request())}
  catch(e){fail((e as Error).message);await client.auth.signOut({scope:'local'})}
  finally{wait(false)}
 }
 useEffect(()=>{void authorize()
  const {data}=client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')set(undefined)})
  return ()=>data.subscription.unsubscribe()
 },[])
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(waiting)return;const fd=new FormData(e.currentTarget);wait(true);fail('')
  try{
    const {error}=await client.auth.signInWithPassword({email:String(fd.get('email')).trim(),password:String(fd.get('password'))})
    if(error)throw error
    await authorize()
  }catch{fail('인트라넷 계정과 네트워크 연결을 확인해 주세요.');wait(false)}
 }
 if(login)return <Planner key={login.id} data={login.studio} id={login.id} exit={()=>{set(undefined);void client.auth.signOut({scope:'local'})}}/>
 return <div className="gate"><div className="signin">
  <section><Wordmark/><div className="heroText"><div className="eyebrow">SPACE　 /　 ITEMS　 /　 PROPOSAL</div>
    <h1>우리 브랜드가<br/>머무는 공간.</h1><p>공간을 고르고 집기를 배치해<br/>나만의 팝업 기획서를 만드세요.</p></div>
    <svg className="art" viewBox="0 0 400 190" aria-hidden><g fill="none" stroke="#c0e762" strokeWidth="1.5"><path d="M20 103L166 35 383 110 238 179Z M20 103v-30L166 5l217 75v30M166 5v30M35 110l145-70m-106 83L220 54m-103 84L264 69m-106 84L306 84m-108 83L348 99M56 86l217 76M93 69l217 76M129 52l217 76" opacity=".5"/><g fill="#143e34"><path d="M84 90l42-20 83 30-42 20zM84 90v-39l42-20 83 30v39L167 120 84 90M84 51l83 30 42-20M167 81v39"/><path d="M223 135V82c0-42 65-66 65-25v47zM223 135l-9-4V78c0-36 46-60 66-41"/><path d="M292 115v-34h43v34c-1 11-41 11-43 0Z"/><ellipse cx="313.5" cy="81" rx="21.5" ry="8"/></g></g></svg>
  </section><form onSubmit={submit}><span className="flag"><LockKeyhole size={13}/>직원 전용 시험 환경</span><h2>기획실 로그인</h2><p>인트라넷 계정으로 로그인하면 세 가지 기획 예시와 2D·3D 편집기가 열립니다.</p>
   <label>회사 이메일<input type="email" name="email" required autoComplete="username" placeholder="name@thewklyn.com"/></label>
   <label>비밀번호<input type="password" autoComplete="current-password" required name="password" placeholder="비밀번호 입력"/></label>
   {err&&<div className="alert" role="alert">{err}</div>}
   <button className="primary" disabled={waiting}>{waiting?'계정 확인 중…':'기획실 열기'} <ChevronRight/></button><small>홈페이지 공개 전 테스트용입니다. 작업 내용은 현재 브라우저에 저장됩니다.</small>
  </form></div></div>
}

function initial(data:Studio):Project{
 return {revision:1,floor:data.floors[0].id,title:'봄 신제품 체험 팝업',intent:'처음 방문한 고객이 제품을 직접 체험하고, 자신에게 맞는 한 가지를 발견하도록 합니다.',flow:data.floors[0].flow,blocks:data.examples}
}
function stored(key:string,data:Studio){
 try{return readProject(localStorage.getItem(key),data)}catch{return null}
}
function Planner({data,id,exit}:{data:Studio;id:string;exit:()=>void}){
 const prefix='wkly-planner-v1-'+data.plan+'-'+id
 const [hash,navigate]=useState(location.hash)
 const staged=useRef<{key:string;project:Project}|null>(null)
 useEffect(()=>{
   function next(){
     if(!location.hash.startsWith('#draft/'))staged.current=null
     navigate(location.hash);window.scrollTo(0,0)
   }
   window.addEventListener('hashchange',next)
   return ()=>window.removeEventListener('hashchange',next)
 },[])
 function begin(project:Project){
   const uid=crypto.randomUUID(),key=prefix+'-draft-'+uid
   staged.current={key,project}
   location.hash='draft/'+uid
 }
 const match=/^#draft\/([a-f0-9-]{36})$/.exec(hash)
 if(hash==='#studio'||match){
   const key=match?prefix+'-draft-'+match[1]:prefix
   const project=stored(key,data)??(staged.current?.key===key?staged.current.project:match?null:initial(data))
   if(!project)return <div className="gate"><div className="panel" style={{padding:30}}>이 브라우저에 저장된 기획안을 찾을 수 없습니다. <a href="#home">기획실 홈으로</a></div></div>
   return <Workspace key={key} data={data} storageKey={key} source={project} exit={exit}/>
 }
 return <Home key={hash} data={data} prefix={prefix} hash={hash} start={begin} exit={exit}/>
}
function Numeric({label,value,change,min=100,max=6000}:{label:string;value:number;change:(n:number)=>void;min?:number;max?:number}){
 const [v,set]=useState(''+value)
 useEffect(()=>set(''+value),[value])
 return <label>{label}<input type="number" value={v} min={min} max={max} onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={()=>{set(''+value);const n=Math.round(Number(v));if(v&&Number.isFinite(n)&&n!==value)change(Math.min(max,Math.max(min,n)))}}/></label>
}
type View='2D'|'나란히'|'3D'
function Workspace({data,storageKey:key,source,exit}:{data:Studio;storageKey:string;source:Project;exit:()=>void}){
 const [p,save]=useState(source)
 const [previous,prior]=useState('')
 const [selected,select]=useState(''),[view,mode]=useState<View>(()=>innerWidth>1160&&data.features.three?'나란히':'2D')
 const [refPic,reference]=useState(false),[put,point]=useState(false),[report,open]=useState(false)
 const [notice,say]=useState(''),[storage,state]=useState('이 기기에 저장'),[confirm,ask]=useState(false)
 const [draft,show]=useState<Item|null>(null)
 const moving=useRef<Item|null>(null)
 const past=useRef<Item[][]>([]),next=useRef<Item[][]>([])
 const f=data.floors.find(a=>a.id===p.floor)!,base=p.blocks[p.floor]
 const items=draft?base.map(x=>x.id===draft.id?draft:x):base
 const current=items.find(i=>i.id===selected)
 const model=(i:Item)=>data.library.find(m=>m.k===i.k)!
 const err=draft?check(f,draft,base):''
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify(p));state('이 기기에 저장됨')}catch{state('저장 실패 · 공간 확인')}}
 useEffect(persist,[p])
 useEffect(()=>{if(notice){const t=setTimeout(()=>say(''),3900);return ()=>clearTimeout(t)}},[notice])
 const reset=()=>{moving.current=null;show(null);point(false)}
 function choose(v:string){select(v);point(false)}
 function commit(rows:Item[],record=true){
   if(record){past.current=[...past.current.slice(-48),base];next.current=[]}
   save(prev=>({...prev,blocks:{...prev.blocks,[f.id]:rows}}))
   reset()
 }
 function undo(reverse=false){
   const src=reverse?next:past,dest=reverse?past:next
   const a=src.current.pop();if(!a)return
   dest.current.push(base);choose(a.some(i=>i.id===selected)?selected:'');commit(a,false)
 }
 function edit(i:Item){
   const reason=check(f,i,base)
   if(reason){say(reason+' · 다른 위치나 규격을 선택하세요.');reset();return}
   commit(base.map(row=>row.id===i.id?i:row))
 }
 function change(patch:Partial<Item>){if(current)edit({...current,...patch})}
 function switchFloor(to:Floor){
   if(f.id===to.id)return
   reset();choose('');reference(false);ask(false);past.current=[];next.current=[]
   if(base.length)prior(f.id)
   const title=p.title.startsWith(f.venue+' ')?to.venue+p.title.slice(f.venue.length):p.title
   save({...p,title,floor:to.id,flow:p.flow===f.flow?to.flow:p.flow})
 }
 function add(source:Item){
   if(base.length>=data.features.limit){say('이용 가능한 집기 수는 층별 '+data.features.limit+'개입니다.');return}
   const i=findSpot(f,{...source,id:crypto.randomUUID()},base)
   if(!i){say('놓을 공간이 부족합니다. 현재 배치를 조정하세요.');return}
   commit([...base,i]);choose(i.id);say('빈자리에 추가했습니다. 끌어서 위치를 바꿔 보세요.')
 }
 const remove=()=>{if(current){commit(base.filter(r=>r.id!==current.id));choose('')}}
 const rotate=()=>{if(current)change({angle:(current.angle+90)%360})}
 const at=(i:Item,x:number,y:number)=>({...i,x:Math.round(x/10)*10,y:Math.round(y/10)*10})
 const actions={
  choose,
  move:(uid:string,x:number,y:number)=>{
    const i=base.find(x=>x.id===uid);if(!i)return
    moving.current=at(i,x,y);show(moving.current)
  },
  done:()=>{const i=moving.current;reset();if(i)edit(i)},
  place:put&&current?(x:number,y:number)=>edit(at(current,x,y)):undefined
 }
 useEffect(()=>{
   const keyboard=(e:KeyboardEvent)=>{
     if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLSelectElement||report)return
     if(e.key==='Escape'){reset();choose('');ask(false)}
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);return}
     if(!current||draft||e.ctrlKey||e.metaKey)return
     if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove()}
     if(e.key.toLowerCase()==='r')rotate()
     const step=e.shiftKey?100:10
     if(e.key.startsWith('Arrow')){
       e.preventDefault()
       change({x:current.x+(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'))*step,y:current.y+(Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp'))*step})
     }
   }
   window.addEventListener('keydown',keyboard);return ()=>window.removeEventListener('keydown',keyboard)
 })
 const venues=data.floors.filter((x,j,a)=>a.findIndex(v=>v.post===x.post)===j)
 const from=data.floors.find(v=>v.id===previous&&p.blocks[v.id].length)||data.floors.find(v=>v.id!==p.floor&&p.blocks[v.id].length)
 const over=f.id==='d1'?'최저 2,030 mm':f.maxH.toLocaleString('ko-KR')+' mm'
 const ref=!!current&&data.plan==='staff'&&model(current).img
 return <main>
 <header><a className="backHome" href="#home" onClick={e=>{if(storage.includes('실패')&&!window.confirm('저장 공간이 부족해 작업이 저장되지 않았습니다. 그래도 이동할까요?'))e.preventDefault()}}>← 기획실 홈</a><Wordmark/><span className="flag"><LockKeyhole/>{data.features.label}</span>
   <div className="end"><button onClick={()=>{persist();say('현재 기기의 저장 상태를 확인했습니다.')}}><Save/>{storage}</button><button onClick={exit} title="로그아웃" aria-label="로그아웃"><LogOut/></button></div>
 </header>
 <div className="app">
 <div className="project">
  <input aria-label="기획명" maxLength={46} value={p.title} onChange={e=>save({...p,title:e.target.value})} placeholder="기획명을 입력하세요"/>
  <div className="end"><button onClick={()=>open(true)} className="primary" disabled={!data.features.export||!!draft}><FileDown/>기획서 만들기</button></div>
 </div>
 <div className="editor">
 <aside className="left panel">
  <div className="line"><h3><MapPin/>공간 선택</h3><a href={venueUrl(f)} target="_blank" rel="noreferrer">공간 원문 <ArrowUpRight/></a></div>
  <div className="venues">{venues.map(x=><button key={x.id} className={f.post===x.post?'on':''} onClick={()=>switchFloor(x)}><span>{x.district}</span><b>{x.venue}</b></button>)}</div>
  <div className="floors">{data.floors.filter(x=>x.post===f.post).map(x=><button className={x.id===f.id?'on':''} key={x.id} onClick={()=>switchFloor(x)}>{x.name} · {p.blocks[x.id].length}개</button>)}</div>
  <p>{f.area}　·　층고 {over}</p>
  <div className="divider"/>
  <h3><LayoutGrid/>아이템 <small>{data.library.length}종</small></h3><p>선택하면 빈자리에 하나씩 추가됩니다.</p>
  <div className="catalog">{data.library.map((m,j)=><button key={m.k} title={size(m)+' mm'} onClick={()=>add(item(m,'add',f.width*f.scale/2,f.height*f.scale/2))}>
  <div className={'tile t'+j}><svg viewBox="0 0 90 54" fill="none" stroke="#293f38" strokeLinejoin="round" strokeWidth="1.3"><ellipse cx="45" cy="45" rx="31" ry="5" fill="#162618" opacity=".07" stroke="none"/><path fill={materials[m.mat].color} d={icons[j]}/><path d={details[j]}/></svg><Plus/></div>{m.name}</button>)}</div>
 </aside>
 <section className="main panel">
  <div className="toolbar">
   <div className="tabs">{(['2D','나란히','3D'] as View[]).map(t=><button key={t} disabled={t!=='2D'&&!data.features.three} className={view===t?'on':''} onClick={()=>{mode(t);reset()}}>{t}</button>)}</div>
   <button title="실행 취소" aria-label="실행 취소" disabled={!past.current.length} onClick={()=>undo()}><Undo2/></button>
   <button title="다시 실행" aria-label="다시 실행" disabled={!next.current.length} onClick={()=>undo(true)}><Redo2/></button>
   <div className="end">
    {view!=='3D'&&f.image&&<button className={refPic?'on':''} onClick={()=>reference(!refPic)}><Layers/>{refPic?'원본 끄기':'원본 겹치기'}</button>}
    <button onClick={()=>ask(true)} aria-label="배치 다시 시작">다시 시작</button>
   </div>
  </div>
  {!base.length&&from&&<div className="copy-plans"><button onClick={()=>{
    try{commit(transfer(data,f,p.blocks[from.id]));say('집기 규격과 마감을 유지했습니다. 새 공간에서 위치를 확인하세요.')}
    catch(e){say((e as Error).message)}
  }}><Copy/>{from.venue} {from.name} 집기 {p.blocks[from.id].length}개 가져오기</button></div>}
  {confirm&&<div className="alert row">현재 층만 변경합니다.<button onClick={()=>{commit(data.examples[f.id]);choose('');ask(false)}}>예시 복원</button><button onClick={()=>{commit([]);choose('');ask(false)}}>비우기</button><button onClick={()=>ask(false)}>취소</button></div>}
  <div className={'display '+(view==='나란히'?'split':'')}>
   {view!=='3D'&&<div className="pane flat">
    <div className="corner"><span><Scan/>2D　{f.venue} · {f.name}</span></div>
    <Plan floor={f} items={items} active={selected} {...actions} underlay={refPic} onError={()=>{reference(false);say('원본을 불러오지 못해 배치도를 유지합니다.')}}/>
    <div className="low"><span className="hatch"/>출입·고정 구역　·　10 mm 단위 이동</div>
   </div>}
   {view!=='2D'&&<Suspense fallback={<div className="pane loading">3D 준비 중…</div>}><Preview key={f.id} floor={f} items={items} active={selected} actions={actions}/></Suspense>}
  </div>
  <div className={'help '+(err?'bad':'')}><MousePointer2/>{err?err+' · 놓으면 이전 위치로 돌아갑니다.':put?'도면이나 3D 바닥에서 이동할 위치를 누르세요.':'집기를 끌어 이동 · 빈 곳을 눌러 선택 해제 · R로 회전 · 방향키로 미세 조정'}</div>
  <div className="tracker"><div className="line"><h3><Box/>배치한 집기　{base.length}개</h3><small>{f.venue}　/　{f.name}</small></div>
    <div className="chips">{base.map((i,n)=><button key={i.id} className={selected===i.id?'on':''} onClick={()=>choose(i.id)}><em>{n+1}</em>{model(i).name}</button>)}{!base.length&&<p>아이템 목록에서 하나를 골라 시작하세요.</p>}</div>
  </div>
 </section>
 <aside className="right panel"><h3><Move/>집기 편집</h3>
 {current?<><div className="line selected"><b>{model(current).name}</b><span>{model(current).desc}</span></div>
 <div className="buttons"><button onClick={rotate}><RotateCw/>90°</button><button onClick={()=>add(current)}><Copy/>복제</button><button onClick={remove}><Trash2/>삭제</button></div>
 <button className={'wide '+(put?'on':'')} onClick={()=>point(!put)}><MapPin/>{put?'이동 취소':'위치 찍기'}</button>
 <div className="divider"/><h4>규격과 방향 <small>mm · °</small></h4>
 <div className="dims">{(['w','d','h','angle'] as const).map((k,j)=><Numeric key={k} label={['폭','깊이','높이','회전'][j]} value={current[k]} change={v=>change({[k]:v})} min={j===3?0:100} max={j===3?359:6000}/>)}</div>
 <div className="line"><h4>마감</h4><small>{materials[current.mat].name}</small></div>
 <div className="swatches">{materials.map((m,n)=><button key={n} style={{background:m.color}} title={m.name} aria-label={m.name} onClick={()=>change({mat:n})} className={n===current.mat?'chosen':''}>{current.mat===n&&<Check/>}</button>)}</div>
 <div className="divider"/>
 <a className="source" target="_blank" rel="noreferrer" href={caseUrl(model(current))}><BookOpen/>관련 아이템 사례 <ArrowUpRight/></a>
 {ref&&<details key={current.k}><summary>사례 사진 참고하기</summary><img loading="lazy" referrerPolicy="no-referrer" className="refImg" src={'https://cdn.imweb.me/thumbnail/20261025/'+model(current).img+'.jpg'} alt="더위클리 참고 사례"/></details>}
 <p>집기는 별도로 설계한 기본 모형입니다. 사진 속 실제 규격과 다를 수 있습니다.</p>
 </>:<div className="none"><Box/><h4>집기를 선택해 보세요</h4><p>2D 또는 3D에서 집기를 누르면 규격, 회전, 마감을 바꿀 수 있습니다.</p></div>}
 <div className="divider"/><h4>공간 확인 사항</h4><p>{f.notes}</p>
 <p>공개 도면의 표기 치수로 환산한 기획용 배치입니다. 제작 전 현장 실측이 필요합니다.</p></aside>
 </div></div>
 {notice&&<div role="status" className="toast" key={notice}>{notice}<button onClick={()=>say('')}><X/></button></div>}
 {report&&<Suspense fallback={<div className="veil">기획서 준비 중…</div>}><Report data={data} project={p} save={save} close={()=>open(false)}/></Suspense>}
 </main>
}
const icons=['M20 44L60 39 72 43 32 49Z M26 43V11L62 6V38Z','M9 24L57 16 81 24V42L31 49 9 41Z','M28 17C28 8 62 8 62 17V40C62 49 28 49 28 40Z','M24 46V23C24 2 60 0 60 16V36L69 40 34 49Z','M19 12L58 5 71 10 31 17Z M19 21L58 14 71 19 31 26Z M19 31L58 24 71 29 31 36Z M19 41L58 34 71 39 31 46Z','M16 41C16 30 74 30 74 41C74 52 16 52 16 41Z M34 16L47 13 46 34 35 36Z','M15 45V23C15 2 68 0 68 19V38L75 42 24 50Z','M13 20L56 13 77 20V41L34 48 13 41Z','M17 32L60 25 72 30V42L28 49 17 44Z M15 12L58 5 74 10V16L28 23 15 18Z']
const details=['M33 18L53 15M33 24L49 22','M9 24L31 31 81 24M31 31V49M9 28L31 35 81 28','M28 17C28 25 62 25 62 17M28 20C28 28 62 28 62 20','M24 36L59 31M24 26L59 21M34 49V39L24 35','M19 12V41M31 17V46M71 10V39M58 5V34','M23 40V13L65 6V37M36 11V17M44 10V15','M56 22a11 11 0 1 1 -22 0a11 11 0 1 1 22 0','M13 20L34 27 77 20M34 27V48','M18 19V32M68 17V28M17 32L28 37 72 30M28 37V49M28 23V17L74 10']
createRoot(document.getElementById('root')!).render(<LoginPage/>)
