import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,ArrowUpRight,FolderOpen,Move,SlidersHorizontal,Upload,MapPin,ChevronLeft,ChevronRight} from 'lucide-react'
import {wordmark} from './webBrand'
import mark from './lab-mark.svg'
import {linkedPlan,readWebsiteFile,websitePick} from './exchange'
import {facades} from './places'
import {item,findSpot,type Project} from './geometry'
import type {Studio} from './service'
import {byKind,cases} from './archive'
import {byPost,editions} from './editions'
import {CasePhoto} from './photos'
import {loadPhotos} from './surfaces'
import Onsite from './onsite'
import {FloorSelect} from './catalog'
import {Plan} from './plan'
import './website.css'

type Props={data:Studio;hash:string;start:(project:Project)=>void}
function received(hash:string,data:Studio){
 try{
   if(hash.startsWith('#pick?')){
     const q=new URLSearchParams(hash.slice(6))
     if(q.has('pos')||q.has('frame'))return {plan:linkedPlan(hash,data)}
     if(q.get('items')===''&&q.has('floor')){
       const {floor:f}=websitePick(hash,data)
       return {plan:blank(data,f.id)}
     }
   }
   return {pick:websitePick(hash,data)}
 }catch(e){return {error:(e as Error).message}}
}
function blank(data:Studio,id:string):Project{
 const f=data.floors.find(f=>f.id===id)!
 return {revision:1,layout:'wkly-real-1',floor:id,title:f.venue+' '+f.name+' 팝업',intent:'공간에 어울리는 집기와 방문객의 이동 경로를 확인합니다.',flow:f.flow,blocks:Object.fromEntries(data.floors.map(v=>[v.id,[]]))}
}
const featured=editions.map(e=>byKind.get(`case-${e.post}`)!)
const categories=Array.from(new Set(featured.map(m=>m.group)))
function label(post:number){return byPost.get(post)?.title||byKind.get(`case-${post}`)?.brand}
function ignore(){}
export default function Website({hash,data,start}:Props){
 const [init]=useState(()=>received(hash,data))
 const [plan,review]=useState(init.plan),[error,warn]=useState(init.error||'')
 const [floor,choose]=useState(init.pick?.floor||data.floors[0])
 const [model,select]=useState(init.pick?.model||byKind.get('case-175380112')!)
 const [group,filter]=useState('추천'),[page,change]=useState(0)
 const [ready,loaded]=useState(''),[large,expand]=useState(false)
 const [note,notify]=useState('')
 const file=useRef<HTMLInputElement>(null)
 const rows=useMemo(()=>[item(model,'website',0,0)],[model])
 const list=group==='추천'?[175380112,175262982,...categories.map(k=>featured.find(m=>m.group===k)!.post)].filter((post,i,a)=>a.indexOf(post)===i).map(post=>byKind.get(`case-${post}`)!):featured.filter(m=>m.group===group)
 const pages=Math.ceil(list.length/4)
 const f=plan?data.floors.find(v=>v.id===plan.floor)!:floor
 useEffect(()=>{
   if(plan||error)return
   let live=true
   notify('')
   loadPhotos(rows).then(ok=>{
     if(!live)return
     if(!ok)notify('인쇄 이미지를 불러오지 못해 기본 마감으로 표시합니다.')
     loaded(model.k)
   }).catch(()=>{if(live)notify('미리보기를 준비하지 못했습니다. 다른 아이템을 선택해 주세요.')})
   return ()=>{live=false}
 },[rows,model,plan,error])
 function pick(nextFloor:typeof floor,nextModel:typeof model){
   select(nextModel);choose(nextFloor);notify('')
   history.replaceState(history.state,'','#web?floor='+nextFloor.id+'&post='+nextModel.post)
 }
 function place(){
   const p=blank(data,f.id)
   const part=findSpot(f,item(model,crypto.randomUUID(),f.width*f.scale/2,f.height*f.scale/2),[])
   if(!part){notify('현재 규격은 이 도면에 들어가지 않습니다. 상세 화면에서 크기를 조정해 주세요.');return}
   p.blocks[f.id]=[part];start(p)
 }
 async function openFile(input:File){
   try{
     if(input.size>160000)throw Error('160 KB 이하의 홈페이지 배치 파일을 선택하세요.')
     const incoming=readWebsiteFile(await input.text(),data)
     review(incoming);warn('');window.scrollTo(0,0)
   }catch(e){warn((e as Error).message)}
 }
 return <div className="webLab">
  <div className="webHead"><div className="webWidth">
    <a href="#web" aria-label="더위클리 기획실 초기 화면" onClick={()=>{review(undefined);warn('');choose(data.floors[0]);select(byKind.get('case-175380112')!);filter('추천');change(0);window.scrollTo(0,0)}}><img src={wordmark} alt="WKLY"/></a>
    <nav aria-label="팝업 기획"><a href="#items">팝업 아이템</a><a href="#home">공간 탐색</a><a className="current" href="#web" onClick={()=>{review(undefined);warn('')}}>팝업 기획실</a></nav>
    <a href="#saved"><FolderOpen/>저장한 기획</a>
  </div></div>
  <main className="webWidth">
   <div className="webTitle"><img src={mark} alt=""/><h1>팝업 기획실</h1><b>테스트</b>
    <button onClick={()=>file.current?.click()}><Upload/>배치 파일 열기</button>
    <input type="file" ref={file} accept=".json,application/json" hidden onChange={e=>{const x=e.target.files?.[0];e.target.value='';if(x)void openFile(x)}}/>
   </div>
   {error?<div className="webError" role="alert"><h2>연결 정보를 확인해 주세요</h2><p>{error}</p><a href="#web" onClick={()=>{warn('');review(undefined)}}>처음부터 시작하기 <ArrowRight/></a></div>:plan?
    <div className="webHero"><section>
     <strong>홈페이지에서 가져온 배치</strong><h2>{plan.title||'팝업 기획안'}</h2>
     <p>{f.venue} · {f.name}　집기 {plan.blocks[f.id].length}개</p>
     <p>{Object.values(plan.blocks).flat().length}개 집기의 규격과 위치를 확인했습니다. 기존 기획은 그대로 두고 이 브라우저에 사본을 만듭니다.</p>
     <button className="webGo" onClick={()=>start(plan)}>2D·3D 편집기로 이어가기 <ArrowRight/></button>
     <a href="#web" onClick={()=>review(undefined)}>새 기획 시작하기</a>
    </section><div className="webPlan"><Plan floor={f} items={plan.blocks[f.id]} active="" choose={ignore} move={ignore} done={ignore} onError={ignore} underlay/></div></div>:
   <>
   <div className="webHero">
    <section>
     <strong>SPACE STUDY　/　{facades.length}개 공간</strong>
     <h2>이 공간에 <br/>놓아볼까요?</h2>
     <div className="webChoice"><MapPin/><FloorSelect floors={data.floors} value={f} change={v=>pick(v,model)}/></div>
     <a href={'#items/'+model.post+'/'+f.id} className="webModel"><CasePhoto model={model}/><span><small>{model.group}　·　{byPost.has(model.post)?'대표 모델':'사례 모델'}</small>{label(model.post)}</span><ArrowUpRight/></a>
     <button className="webGo" onClick={place}>도면에 배치하기 <ArrowRight/></button>
     <button className="webBlank" onClick={()=>start(blank(data,f.id))}>빈 도면으로 시작</button>
    </section>
    <div className="webPhoto" key={f.id+model.k}>
     {ready===model.k?<Onsite floor={f} items={rows} active="website" inline={!large} close={()=>expand(false)}/>:<span role="status">{note||'3D 모델 준비 중…'}</span>}
     {!large&&<b><Move/>끌어서 위치 조정</b>}
     <button disabled={ready!==model.k} onClick={()=>expand(true)}><SlidersHorizontal/>조명·각도 조절</button>
    </div>
   </div>
   <div className="webNote" role="status">{note||'공간 대표 사진에 합성한 시안입니다. 실제 층과 다를 수 있습니다. 사진에서 옮긴 위치는 도면에 반영되지 않습니다.'}</div>
   <div className="webShelf"><h2>아이템 바꿔보기</h2><a href={'#items/'+f.id}>전체 {cases.length.toLocaleString('ko-KR')}건 <ArrowUpRight/></a></div>
   <div className="webTabs">{['추천',...categories].map(k=><button key={k} aria-pressed={group===k} onClick={()=>{filter(k);change(0)}}>{k}</button>)}</div>
   <div className="webCards">{list.slice(page*4,page*4+4).map(m=><button key={m.k} aria-pressed={model===m} onClick={()=>{
      pick(f,m)
      document.querySelector('.webHero')?.scrollIntoView({block:'nearest'})
    }}><CasePhoto model={m}/><span>{label(m.post)}<ArrowUpRight/></span></button>)}</div>
   <div className="webPager"><button aria-label="이전 아이템" disabled={!page} onClick={()=>change(page-1)}><ChevronLeft/></button>{page+1} / {pages}<button aria-label="다음 아이템" disabled={page+1===pages} onClick={()=>change(page+1)}><ChevronRight/></button></div>
   </>}
  </main>
  <div className="webFoot webWidth">THE WKLY　/　POP-UP LAB <span>브라우저에 저장되는 기획용 시안입니다. 제작 전 실측과 이미지 사용 권한을 확인하세요.</span></div>
 </div>
}
