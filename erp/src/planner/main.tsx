import {createRoot} from 'react-dom/client'
import {useMemo,useState,useEffect,useRef,lazy,Suspense} from 'react'
import {Box,ArrowUpRight,MousePointer2,Copy,RotateCw,Trash2,Undo2,Redo2,FileDown,Save,Move,MapPin,Plus,Scan,Check,X,Globe,LayoutGrid} from 'lucide-react'
import {restore} from './client'
import {check,materials,size,item,findSpot,venueUrl,caseUrl,type Floor,type Front,type Item,type Project} from './geometry'
import {workspace,type Studio} from './service'
import {FloorSelect,Gallery} from './catalog'
import {asset,facade} from './places'
import {Plan,original} from './plan'
import {CasePhoto} from './photos'
import './style.css'
import './experience.css'
import {Home} from './home'
import {useCasesLive} from './live'
import {cases,withLab} from './archive'
import {bounds,grounds,resizeGrounds,street} from './grounds'
import {trialProject,scenePair,testProject} from './trialKit'
import './tour.css'
import {loadPhotos} from './surfaces'
import {transfer} from './brief'
const Website=lazy(()=>import('./website'))
const ItemGallery=lazy(()=>import('./itemGallery'))
const Survey=lazy(()=>import('./surveyLab'))
const Lab=lazy(()=>import('./rehearsal'))
const Ad=lazy(()=>import('./outdoor'))
const Onsite=lazy(()=>import('./onsite'))
const Render=lazy(()=>import('./render'))
const Preview=lazy(()=>import('./view'))
const Report=lazy(()=>import('./report'))
function Wordmark(){return <div className="word"><b>THE WKLY<span>.</span></b><em>팝업 기획실</em></div>}
function initial(data:Studio):Project{
 return {revision:1,layout:'wkly-real-1',floor:data.floors[0].id,title:'봄 신제품 체험 팝업',intent:'처음 방문한 고객이 제품을 직접 체험하고, 자신에게 맞는 한 가지를 발견하도록 합니다.',flow:data.floors[0].flow,blocks:data.examples}
}
const data=workspace()
// A dedicated, deletable draft for the guided trial. Never replace an existing studio project.
const tourDraft='-draft-3da7281d-b827-48ef-bf6a-176896915100'
function Planner(){
 const live=useCasesLive()
 const prefix='wkly-visitor-v1'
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
 const incoming=new URLSearchParams(hash.startsWith('#pick?')?hash.slice(6):'')
 if(hash==='#web'||hash.startsWith('#web?')||incoming.has('pos')||incoming.has('frame')||incoming.get('items')===''&&incoming.has('floor'))
   return <Suspense fallback={<div className="gate">팝업 기획실 준비 중…</div>}><Website key={hash} data={data} hash={hash} start={begin}/></Suspense>
 const browse=/^#items(?:\/([a-z0-9-]+))?(?:\/([a-z0-9-]+))?$/.exec(hash)
 if(browse)return <Suspense fallback={<div className="gate">사례 모형 준비 중…</div>}><ItemGallery key={hash} live={live} options={data.floors} floor={data.floors.find(f=>f.id===(browse[2]||browse[1]))||data.floors[0]} post={Number(browse[1])||undefined} close={()=>{location.hash=browse[2]?'web?floor='+browse[2]+'&post='+browse[1]:'home'}} apply={(i,f)=>{
    const placed=findSpot(f,{...i,id:crypto.randomUUID()},[])
    if(!placed)return '이 공간에 맞게 규격을 줄이거나 다른 층을 선택하세요.'
    begin({...initial(data),title:f.venue+' 팝업 기획안',intent:'사례 모형을 배치해 공간의 분위기와 방문객 동선을 검토합니다.',floor:f.id,flow:f.flow,blocks:Object.fromEntries(data.floors.map(v=>[v.id,v.id===f.id?[placed]:[]]))})
    return ''
 }}/></Suspense>
 const test=/^#test(?:\/([a-z0-9-]+))?$/.exec(hash)
 if(test)return <Workspace live={live} begin={begin} key={hash} data={data} storageKey="test" source={testProject(data,test[1])}/>
 const match=/^#draft\/([a-f0-9-]{36})$/.exec(hash)
 if(hash==='#tour'||hash==='#studio'||hash==='#previous'||match){
   const key=hash==='#tour'?prefix+tourDraft:match?prefix+'-draft-'+match[1]:hash==='#previous'?prefix:prefix+'-real-studio'
   let existing:ReturnType<typeof restore>=null
   try{existing=restore(localStorage.getItem(key),data)}catch{/* storage unavailable */}
   const project=existing?.project??(staged.current?.key===key?staged.current.project:hash==='#tour'?trialProject(data):hash==='#studio'?initial(data):null)
   if(!project)return <div className="gate"><div className="panel" style={{padding:30}}>이 브라우저에 저장된 기획안을 찾을 수 없습니다. <a href="#home">기획실 홈으로</a></div></div>
   return <Workspace live={live} begin={begin} key={key} data={existing?.data??(project.room?workspace(project.room):data)} storageKey={key} source={project}/>
 }
 return <Home key={hash} data={data} prefix={prefix} hash={hash} start={begin}/>
}
function Numeric({label,value,change,min=100,max=6000}:{label:string;value:number;change:(n:number)=>void;min?:number;max?:number}){
 const [v,set]=useState(''+value)
 useEffect(()=>set(''+value),[value])
 return <label>{label}<input type="number" value={v} min={min} max={max} onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={()=>{set(''+value);const n=Math.round(Number(v));if(v&&Number.isFinite(n)&&n!==value)change(Math.min(max,Math.max(min,n)))}}/></label>
}
type View='2D'|'나란히'|'3D'
function Workspace({live,data:initialData,storageKey:key,source,begin}:{live:ReturnType<typeof useCasesLive>;begin:(p:Project)=>void;data:Studio;storageKey:string;source:Project}){
 const rawData=useRef(initialData).current
 const [p,save]=useState(source)
 const testing=key==='test'
 const [layer,openLayer]=useState<'lab'|'render'|'gallery'|'items'|'adjust'|'ad'|'onsite'|'survey'|''>(testing?'survey':'')
 const [pictures,attach]=useState<Record<string,{src:string;fingerprint:string;custom?:boolean}>>({})
 const data=useMemo(()=>{
   const floors=resizeGrounds(rawData.floors,p.fronts).map(f=>{
     const photo=pictures['ad'+f.post]
     if(!f.front||!photo||(!street(f)&&!photo.custom))return f
     return {...f,backdrop:photo.src,customPhoto:photo.custom}
   })
   return {...rawData,floors}
 },[rawData,p.fronts,pictures])
 const tour=testing||key.endsWith(tourDraft)
 const [setup,showSetup]=useState(false)
 const [underlay,reference]=useState(true)
 const [zoom,magnify]=useState(1)
 const [previous,prior]=useState('')
 const [selected,select]=useState(()=>source.blocks[source.floor].find(i=>i.k.startsWith('case-'))?.id||''),[view,mode]=useState<View>(()=>data.floors.find(v=>v.id===source.floor)?.openAir?'3D':innerWidth>1160&&data.features.three?'나란히':'2D')
 const [put,point]=useState(false),[report,open]=useState(false)
 const [notice,say]=useState(''),[storage,state]=useState('이 기기에 저장'),[confirm,ask]=useState(false)
 const [draft,show]=useState<Item|null>(null)
 const moving=useRef<Item|null>(null)
 const past=useRef<Item[][]>([]),next=useRef<Item[][]>([])
 const f=data.floors.find(a=>a.id===p.floor)!,base=p.blocks[p.floor]
 const sceneKey=useMemo(()=>crypto.randomUUID(),[f])
 const items=draft?base.map(x=>x.id===draft.id?draft:x):base
 const fingerprint=JSON.stringify([base,f.front])
 const sibling=data.floors.find(a=>a.post===f.post&&(f.openAir?!a.openAir:!!a.front))
 const canSeed=tour&&!!f.front&&!base.length&&sibling&&!p.blocks[sibling.id].length
 function fillPair(){
   if(!canSeed)return
   const {inside,out,indoors,outside}=scenePair(data,f.post)
   save({...p,blocks:{...p.blocks,[inside.id]:indoors,[out.id]:outside}})
   past.current=[];next.current=[];choose('');say('빈 실내외 구역 두 곳에 집기를 배치했습니다.')
 }
 const attached=(floor:Floor)=>{
   const k=floor.id,sign=JSON.stringify([p.blocks[k],floor.front])
   return [pictures[k]?.fingerprint===sign?pictures[k].src:'',pictures['ad'+floor.post]?.src||'',pictures['photo'+k]?.fingerprint===sign?pictures['photo'+k].src:'']
 }
 const captures=attached(f)
 const [ready,done]=useState(''),[reload,again]=useState(0)
 const photos=JSON.stringify(base.filter(i=>i.k.startsWith('case-')).map(i=>i.k))
 const waiting=photos!=='[]'&&ready!==photos
 useEffect(()=>{
   let alive=true
   if(photos!=='[]'){
     done('')
     loadPhotos(base).then(ok=>{
       if(!alive)return
       done(photos)
       if(!ok)say('일부 사진을 읽지 못해 선택한 마감으로 표시합니다.')
     }).catch(()=>{if(alive)done('error')})
   }
   return ()=>{alive=false}
 },[photos,reload,layer==='items'])
 const current=items.find(i=>i.id===selected)
 const model=(i:Item)=>data.library.find(m=>m.k===i.k)!
 const err=draft?check(f,draft,base):''
 const persist=()=>{if(testing)return;try{localStorage.setItem(key,JSON.stringify(withLab(p)));state('이 기기에 저장됨')}catch{state('저장 실패 · 공간 확인')}}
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
   reset();choose('');ask(false);reference(true);magnify(1);past.current=[];next.current=[]
   showSetup(false)
   if(to.openAir)mode('3D')
   else if(f.openAir)mode(innerWidth>1240?'나란히':'2D')
   if(base.length)prior(f.id)
   const title=p.title.startsWith(f.venue+' ')?to.venue+p.title.slice(f.venue.length):p.title
   save({...p,title,floor:to.id,flow:p.flow===f.flow?to.flow:p.flow})
 }
 function changeGround(front:Front){
   const to=grounds(f.post,front)
   if(base.some(i=>check(to,i,base))){say('새 경계나 통로에 집기가 걸립니다. 먼저 집기를 옮겨 주세요.');return}
   past.current=[];next.current=[]
   save({...p,fronts:{...p.fronts,[f.id]:front}})
 }
 function dropResult(source:Item){
   if(base.length>=data.features.limit)return '구역마다 집기 '+data.features.limit+'개까지 배치할 수 있습니다.'
   const next=findSpot(f,{...source,id:crypto.randomUUID()},base)
   if(!next)return '빈 공간이 부족합니다. 배치된 집기를 옮겨 주세요.'
   commit([...base,next]);choose(next.id);openLayer('')
   mode('3D');say('변환된 모형을 추가했습니다. 위치와 규격을 조절해 보세요.')
   return ''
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
     if(layer)return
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
 function copyToVenue(){
   try{
     const dest=workspace()
     const floor=dest.floors.find(v=>v.id===f.id)!
     const blocks=Object.fromEntries(dest.floors.map(v=>[v.id,transfer(dest,v,p.blocks[v.id])]))
     begin({...p,layout:'wkly-real-1',title:floor.venue+' · '+p.title.slice(0,35),blocks})
   }catch(e){say((e as Error).message)}
 }
 const over=f.maxH.toLocaleString('ko-KR')+' mm'
 return <main>
 <header><a className="backHome" href="#home" onClick={e=>{if(storage.includes('실패')&&!window.confirm('저장 공간이 부족해 작업이 저장되지 않았습니다. 그래도 이동할까요?'))e.preventDefault()}}>← 기획실 홈</a><Wordmark/><span className="flag"><Globe/>{data.features.label}</span>
   <div className="end">{testing?<><small>테스트 · 새로고침 시 초기화</small><button onClick={()=>begin(p)}><Save/>사본 저장</button></>:<button onClick={()=>{persist();say('현재 기기의 저장 상태를 확인했습니다.')}}><Save/>{storage}</button>}</div>
 </header>
 <div className="app">
 <div className="project">
  <input aria-label="기획명" maxLength={46} value={p.title} onChange={e=>save({...p,title:e.target.value})} placeholder="기획명을 입력하세요"/>
  <div className="end">
   {p.layout&&<button title={base.length?'현장 사진에 3D 합성':'집기를 먼저 배치하세요'} disabled={!base.length||waiting} onClick={()=>openLayer('onsite')}>현장 사진 합성</button>}
   {p.layout&&<button className="openAd"  onClick={()=>openLayer('ad')}>옥외광고</button>}
   <button onClick={()=>openLayer('render')} disabled={!!draft||waiting}>실사 렌더</button>
   <button onClick={()=>open(true)} className="primary" disabled={!data.features.export||!!draft}><FileDown/>기획서 만들기</button></div>
 </div>
 {!p.room&&!p.layout&&<div className="copy-plans">이전 예시 평면으로 저장한 기획입니다. <button onClick={copyToVenue}><Copy/>실제 공간에 사본 만들기</button></div>}
 {p.layout&&<section className="tourBar" aria-label="실내외 통합 체험">
  <div className="switchSite">
   <select aria-label="실내외 체험 공간" value={f.post} onChange={e=>{
    const group=data.floors.filter(v=>v.post===Number(e.target.value))
    switchFloor(f.openAir?group.find(v=>v.front)!:group[0])
   }}>{venues.map(v=><option key={v.post} value={v.post}>{v.venue}</option>)}</select>
   <div className="tourTabs">{data.floors.filter(a=>a.post===f.post).map(a=><button key={a.id} aria-pressed={a.id===f.id} className={a===f?'on':''} onClick={()=>switchFloor(a)}>
     {a.front?'외부 3D':a.name}<span>{p.blocks[a.id].length}</span></button>)}</div>
  </div>
  <div className="testBtns">
   <button className="on" disabled={!!draft} onClick={()=>openLayer('survey')}>공간 사진 3D</button>
   {canSeed&&<button onClick={fillPair}>실내외 예시 채우기</button>}
   {f.front&&<button aria-expanded={setup} onClick={()=>showSetup(!setup)}>외부 치수</button>}
   <button className="tryPhoto" onClick={()=>openLayer('lab')}><Scan/>사진 자동 변환 체험</button>
   <button onClick={()=>openLayer('items')} title="사례와 자동 감지 상태 확인">{live.label} {live.added?'· 신규 '+live.added:''}</button>
  </div>
 </section>}
 {f.front&&setup&&<div className="siteDims panel">
   {(Object.keys(bounds) as (keyof Front)[]).map((field,n)=><Numeric key={field} label={['건물 폭 (mm)','건물 높이 (mm)','앞 공간 깊이 (mm)','건물 깊이 (mm)','진입 위치 (%)','표면 깊이 (mm)'][n]} value={f.front![field]} min={bounds[field][0]} max={bounds[field][1]} change={val=>changeGround({...f.front!,[field]:val})}/>)}
   <button onClick={()=>changeGround(grounds(f.post).front!)}>기본 치수</button>
   <small>사진을 참고한 가정값입니다. 진입 위치는 왼쪽에서 잰 비율이며 1.4 m 통로를 비워 둡니다. 치수를 바꾸면 이전 배치의 실행 취소 기록이 초기화됩니다.</small>
 </div>}
 <div className="editor">
 <aside className="left panel">
  <div className="line"><h3><MapPin/>공간 선택</h3><a href={venueUrl(f)} target="_blank" rel="noreferrer">{f.image||f.front?'공간 원문':'공간 사례'} <ArrowUpRight/></a></div>
  {p.layout&&<><button className="wide" onClick={()=>openLayer('gallery')}>전체 공간 {venues.length}곳 보기</button>
  <FloorSelect floors={data.floors} value={f} change={switchFloor}/></>}
  {!tour&&<><div className="venues">{venues.filter((x,j)=>j<2||x.post===f.post).map(x=><button key={x.id} className={f.post===x.post?'on':''} onClick={()=>switchFloor(x)}><span>{x.district}</span><b>{x.venue}</b></button>)}</div>
  <div className="floors">{data.floors.filter(x=>x.post===f.post).map(x=><button className={x.id===f.id?'on':''} key={x.id} onClick={()=>switchFloor(x)}>{x.name} · {p.blocks[x.id].length}개</button>)}</div>
  </>}<p>{f.area}　·　{f.openAir?'옥외 계획':f.assumedHeight?'가정 층고 3 m':f.ceiling===f.maxH?'층고 '+over:'층고 2,030~2,400 mm'}</p>
   {f.front&&<div className="tourInfo">{(f.backdrop||street(f))&&<img src={f.backdrop||asset(facade(f)!.photo)} alt="건물 앞 참고 사진"/>}
      <p>{f.customPhoto?'직접 선택한 사진을 정면에 맞춘 시안입니다.':street(f)?'사진으로 추정한 전면입니다.':'외관 사진이 없어 가상 건물을 사용합니다.'} <b>외부 치수</b>에서 모형 크기를 바꿀 수 있습니다.</p>
      <button className="wide" onClick={()=>openLayer('ad')}>외관 사진 · 광고 적용</button>
    </div>}
   {f.approximate&&!f.front&&<p className="estimated">초록색은 배치 구역입니다. 축척과 경계는 추정값입니다.</p>}
  {f.image&&<a className="floorLink"  href={original(f)} target="_blank" rel="noreferrer">원본 도면 크게 보기 <ArrowUpRight/></a>}
  <div className="divider"/>
  <h3><LayoutGrid/>아이템 사례</h3>
  <button className="wide primary" onClick={()=>openLayer('items')}><Box/>사진 3D · 전체 {cases.length.toLocaleString('ko-KR')}건</button>
  {waiting&&(ready==='error'?<button onClick={()=>again(reload+1)}>사진 모형 다시 불러오기</button>:<p>입체 모형 준비 중…</p>)}
  <p>기본 집기 9종은 누르면 바로 추가됩니다.</p>
  <div className="catalog">{data.library.filter(m=>!m.photo).map((m,j)=><button key={m.k} aria-label={m.name+' 배치'} title={m.brand+' · '+size(m)+' mm'} onClick={()=>add(item(m,'add',f.width*f.scale/2,f.height*f.scale/2))}>
  <div className={'tile t'+j}><CasePhoto model={m}><svg viewBox="0 0 90 54" fill="none" stroke="#293f38" strokeLinejoin="round" strokeWidth="1.3"><ellipse cx="45" cy="45" rx="31" ry="5" fill="#162618" opacity=".07" stroke="none"/><path fill={materials[m.mat].color} d={icons[j]}/><path d={details[j]}/></svg></CasePhoto><Plus/></div>{m.name}</button>)}</div>
 </aside>
 <section className="main panel">
  {p.layout&&sibling&&<div className="tourHint">
   <span>{f.front?(f.customPhoto?'직접 선택한 사진':street(f)?'외관 사진 기반':'가상 외관')+' · 건물과 진입 통로는 기획용 추정치입니다.':tour?'집기를 옮기고 실내외 기획서를 만들어 보세요.':f.openAir?'실외 구역 · 난간과 높이는 가정값입니다.':'실내 도면과 외부 배치를 함께 저장합니다.'}</span>
   <button onClick={()=>switchFloor(sibling)}>{f.openAir?'실내 도면':'외부 공간'} →</button>
  </div>}
  <div className="toolbar">
   <div className="tabs">{(['2D','나란히','3D'] as View[]).map(t=><button key={t} disabled={t!=='2D'&&!data.features.three} className={view===t?'on':''} onClick={()=>{mode(t);reset()}}>{t}</button>)}</div>
   <button title="실행 취소" aria-label="실행 취소" disabled={!past.current.length} onClick={()=>undo()}><Undo2/></button>
   <button title="다시 실행" aria-label="다시 실행" disabled={!next.current.length} onClick={()=>undo(true)}><Redo2/></button>
   <div className="end">
    {view!=='3D'&&f.image&&<button aria-pressed={underlay} className={underlay?'on':''} onClick={()=>reference(!underlay)}>{underlay?'원본 도면 끄기':'원본 도면 켜기'}</button>}
    <button onClick={()=>ask(true)} aria-label="배치 다시 시작">다시 시작</button>
   </div>
  </div>
  {!canSeed&&!base.length&&from&&<div className="copy-plans"><button onClick={()=>{
    try{commit(transfer(data,f,p.blocks[from.id]));say('집기 규격과 마감을 유지했습니다. 새 공간에서 위치를 확인하세요.')}
    catch(e){say((e as Error).message)}
  }}><Copy/>{from.venue} {from.name} 집기 {p.blocks[from.id].length}개 가져오기</button></div>}
  {confirm&&<div className="alert row">현재 층만 변경합니다.<button onClick={()=>{commit(data.examples[f.id]);choose('');ask(false)}}>{p.room?'초기화':'예시 복원'}</button><button onClick={()=>{commit([]);choose('');ask(false)}}>비우기</button><button onClick={()=>ask(false)}>취소</button></div>}
  <div className={'display '+(view==='나란히'?'split':'')}>
   {view!=='3D'&&<div className="pane flat">
    <div className="corner"><span><Scan/>2D　{f.venue} · {f.name}</span>
     <div className="mag"><button aria-label="2D 축소" onClick={()=>magnify(zoom-.5)} disabled={zoom<=1}>−</button><button onClick={()=>magnify(1)} title="전체 도면">{zoom*100}%</button><button aria-label="2D 확대" onClick={()=>magnify(zoom+.5)} disabled={zoom>=3}>＋</button></div>
    </div>
    <div className="paper" key={f.id}><div style={{width:zoom*100+'%',height:zoom*100+'%'}}>
    <Plan floor={f} items={items} active={selected} underlay={!!f.image&&underlay} onError={()=>{reference(false);say('원본 사진을 불러오지 못해 같은 공간의 2D 배치도를 표시합니다.')}} {...actions}/>
    </div></div>
    <div className="low"><span className="hatch"/>출입·고정 구역　·　10 mm 단위 이동</div>
   </div>}
   {view!=='2D'&&<Suspense fallback={<div className="pane loading">3D 준비 중…</div>}><Preview key={sceneKey} floor={f} items={items} active={selected} actions={actions}/></Suspense>}
  </div>
  <div className={'help '+(err?'bad':'')}><MousePointer2/>{err?err+' · 놓으면 이전 위치로 돌아갑니다.':put?'도면이나 3D 바닥에서 이동할 위치를 누르세요.':'집기를 끌어 이동 · 빈 곳을 눌러 선택 해제 · R로 회전 · 방향키로 미세 조정'}</div>
   {captures.some(Boolean)&&<div className="shots">{captures.map((src,j)=>src&&<button key={j} onClick={()=>attach(a=>{const b={...a};delete b[j===2?'photo'+f.id:j?'ad'+f.post:f.id];if(j===1){delete b['yard-'+f.post];delete b['photoyard-'+f.post]}return b})}><img src={src}/>{['렌더','광고','사진 합성'][j]} 첨부 해제 ×</button>)}<small>현재 편집 중에만 보관됩니다.</small></div>}
  <div className="tracker"><div className="line"><h3><Box/>배치한 집기　{base.length}개</h3><small>{f.venue}　/　{f.name}</small></div>
    <div className="chips">{base.map((i,n)=><button key={i.id} className={selected===i.id?'on':''} onClick={()=>choose(i.id)}><em>{n+1}</em>{model(i).name}</button>)}{!base.length&&<p>아이템 목록에서 하나를 골라 시작하세요.</p>}</div>
  </div>
 </section>
 <aside className="right panel"><h3><Move/>집기 편집</h3>
 {current?<><div className="line selected"><b>{model(current).name}</b><span>{model(current).desc}</span></div>
 {model(current).post?<a className="selectedCase" href={caseUrl(model(current))} target="_blank" rel="noreferrer"><CasePhoto model={model(current)}/><span>{model(current).brand} <ArrowUpRight/></span></a>:<div className="selectedCase"><CasePhoto model={model(current)}/><span>내 사진 · 기기 저장</span></div>}
 {model(current).photo&&<button className="wide" onClick={()=>openLayer('adjust')}><Box/>3D 구조 · 사진 범위 수정</button>}
 <div className="buttons"><button onClick={rotate}><RotateCw/>90°</button><button onClick={()=>add(current)}><Copy/>복제</button><button onClick={remove}><Trash2/>삭제</button></div>
 <button className={'wide '+(put?'on':'')} onClick={()=>point(!put)}><MapPin/>{put?'이동 취소':'위치 찍기'}</button>
 <div className="divider"/><h4>규격과 방향 <small>mm · °</small></h4>
 <div className="dims">{(['w','d','h','angle'] as const).map((k,j)=><Numeric key={k} label={['폭','깊이','높이','회전'][j]} value={current[k]} change={v=>change({[k]:v})} min={j===3?0:100} max={j===3?359:6000}/>)}</div>
 <div className="line"><h4>{model(current).photo&&!current.plain?'자동 마감 · 색상 변경':'마감'}</h4><small>{model(current).photo&&!current.plain?"자동":materials[current.mat].name}</small></div>
 <div className="swatches">{materials.map((m,n)=><button key={n} style={{background:m.color}} title={m.name} aria-label={m.name} onClick={()=>change({mat:n})} className={n===current.mat?'chosen':''}>{current.mat===n&&(!model(current).photo||current.plain)&&<Check/>}</button>)}</div>
 <div className="divider"/>

 <p>{model(current).photo?'측면과 뒷면은 구조와 윤곽을 바탕으로 추정했습니다. 제작 전 규격을 확인하세요.':'집기는 별도로 설계한 기본 모형입니다. 사진 속 실제 규격과 다를 수 있습니다.'}</p>
 </>:<div className="none"><Box/><h4>집기를 선택해 보세요</h4><p>2D 또는 3D에서 집기를 누르면 규격, 회전, 마감을 바꿀 수 있습니다.</p></div>}
 <div className="divider"/><h4>공간 확인 사항</h4><p>{f.notes}</p>
 <p>{f.front?'외부 배치 영역은 사용 가능 여부가 확정되지 않은 가상 범위입니다.':p.room?'직접 입력한 치수의 가상 공간입니다.':f.image?(f.approximate?'주요 사용 구역 위주로 표현한 기획용 도면입니다.':'더위클리 도면의 기준 치수로 맞춘 기획용 배치입니다.'):'이전 버전의 예시 평면입니다.'} 실제 시공 전에는 현장 확인이 필요합니다.</p></aside>
 </div></div>
 {notice&&<div role="status" className="toast" key={notice}>{notice}<button onClick={()=>say('')}><X/></button></div>}
 {layer==='survey'&&<Suspense fallback={<div className="veil">공간 사진 준비 중…</div>}><Survey floor={f} floors={data.floors} items={base} loading={waiting} testing={testing} seed={()=>{if(testing&&!base.length)commit(testProject(data,f.id).blocks[f.id])}} switchFloor={switchFloor}
    close={()=>openLayer('')} edit={()=>{openLayer('');mode('3D')}} render={()=>openLayer('render')}
    apply={src=>{attach(a=>({...a,['photo'+f.id]:{src,fingerprint}}));openLayer('');say('현재 구역의 현장 사진 합성 시안을 기획서에 추가했습니다.')}}/></Suspense>}
 {layer==='lab'&&<Suspense fallback={<div className="veil">변환 준비 중…</div>}><Lab floor={f} close={()=>openLayer('')} apply={dropResult}/></Suspense>}
 {(layer==='items'||layer==='adjust')&&<Suspense fallback={<div className="veil">사례 모형 준비 중…</div>}><ItemGallery live={live} floor={f} edit={layer==='adjust'?current:undefined} close={()=>openLayer('')} apply={i=>{
   if(layer==='adjust'){
     const problem=check(f,i,base)
     if(problem)return problem+' · 규격을 조정하세요.'
     edit(i)
   }else{
     if(base.length>=data.features.limit)return '층별 집기는 '+data.features.limit+'개까지 배치할 수 있습니다.'
     const next=findSpot(f,{...i,id:crypto.randomUUID()},base)
     if(!next)return '빈 공간이 부족합니다. 규격을 줄여 보세요.'
     commit([...base,next]);choose(next.id)
   }
   openLayer('');return ''
 }}/></Suspense>}
 {layer==='gallery'&&<Gallery floors={data.floors} close={()=>openLayer('')} choose={v=>{switchFloor(v);openLayer('')}} advert={v=>{switchFloor(v);openLayer('ad')}}/>}
 {layer==='render'&&<Suspense fallback={<div className="veil">렌더 준비 중…</div>}><Render floor={f} items={base} active={selected} close={()=>openLayer('')} apply={src=>{attach(a=>({...a,[f.id]:{src,fingerprint}}));openLayer('')}}/></Suspense>}
 {layer==='onsite'&&facade(f)&&base.length>0&&<Suspense fallback={null}><Onsite floor={f} items={base} active={selected} close={()=>openLayer('')} apply={src=>{attach(a=>({...a,['photo'+f.id]:{src,fingerprint}}));openLayer('')}}/></Suspense>}
 {layer==='ad'&&facade(f)&&<Suspense fallback={null}><Ad floor={f} close={()=>openLayer('')} apply={(src,custom)=>{attach(a=>{const b={...a,['ad'+f.post]:{src,custom,fingerprint:''}};delete b['yard-'+f.post];delete b['photoyard-'+f.post];return b});openLayer('');if(f.front)mode('3D')}}/></Suspense>}
 {report&&<Suspense fallback={<div className="veil">기획서 준비 중…</div>}><Report captures={attached} data={data} project={p} save={save} close={()=>open(false)}/></Suspense>}
 </main>
}
const icons=['M20 44L60 39 72 43 32 49Z M26 43V11L62 6V38Z','M9 24L57 16 81 24V42L31 49 9 41Z','M28 17C28 8 62 8 62 17V40C62 49 28 49 28 40Z','M24 46V23C24 2 60 0 60 16V36L69 40 34 49Z','M19 12L58 5 71 10 31 17Z M19 21L58 14 71 19 31 26Z M19 31L58 24 71 29 31 36Z M19 41L58 34 71 39 31 46Z','M16 41C16 30 74 30 74 41C74 52 16 52 16 41Z M34 16L47 13 46 34 35 36Z','M15 45V23C15 2 68 0 68 19V38L75 42 24 50Z','M13 20L56 13 77 20V41L34 48 13 41Z','M17 32L60 25 72 30V42L28 49 17 44Z M15 12L58 5 74 10V16L28 23 15 18Z']
const details=['M33 18L53 15M33 24L49 22','M9 24L31 31 81 24M31 31V49M9 28L31 35 81 28','M28 17C28 25 62 25 62 17M28 20C28 28 62 28 62 20','M24 36L59 31M24 26L59 21M34 49V39L24 35','M19 12V41M31 17V46M71 10V39M58 5V34','M23 40V13L65 6V37M36 11V17M44 10V15','M56 22a11 11 0 1 1 -22 0a11 11 0 1 1 22 0','M13 20L34 27 77 20M34 27V48','M18 19V32M68 17V28M17 32L28 37 72 30M28 37V49M28 23V17L74 10']
createRoot(document.getElementById('root')!).render(<Planner/>)
