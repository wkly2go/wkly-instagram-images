import {useEffect,useRef,useState} from 'react'
import {Camera,Move,RotateCcw,Layers3} from 'lucide-react'
import {Layer,FloorSelect} from './catalog'
import {asset} from './places'
import {Plan} from './plan'
import {venueUrl,type Floor,type Item} from './geometry'
import {surveys} from './viewIndex'
import {lens,materialStudy} from './survey'
import {install,rest,source,type Pose} from './photoSpace'
import './survey.css'

type Props={floor:Floor;floors:Floor[];items:Item[];testing:boolean;seed:()=>void;loading:boolean;switchFloor:(floor:Floor)=>void;close:()=>void;edit:()=>void;render:()=>void;apply:(url:string)=>void}
const cap=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x))
const noop=()=>{}
export default function Survey(props:Props){
 const {floor:f,floors,testing,switchFloor}=props
 return <Layer title={testing?'공간 사진 3D 테스트':'공간 사진 3D'} close={props.close}>
  <div className="studyBar"><FloorSelect floors={floors} value={f} change={switchFloor}/>
  <div>{floors.filter(a=>a.post===f.post).map(a=><button type="button" key={a.id} aria-pressed={a.id===f.id} className={a.id===f.id?'on':''} onClick={()=>switchFloor(a)}>{a.front?'외부':a.name}</button>)}</div></div>
  <Space key={f.id} {...props}/>
 </Layer>
}

function Space(props:Props){
 const {floor:f}=props
 const [i,pick]=useState(0)
 const entry=surveys[f.id]
 return <Frame key={i} {...props} i={i} gallery={entry&&<div className="studyStrip" aria-label="현장 촬영 사진">
  {entry.files.map((file,j)=><button key={file} className={j===i?'chosen':''} aria-pressed={j===i} aria-label={'사진 '+(j+1)} onClick={()=>pick(j)}>
   <img src={asset(file)} alt=""/><span>{f.id==='yard-176896915'?['본관 정면','본관 사선','진입로','별관 앞'][j]:f.id==='v24-fpm1'?['출입구 방향','반대 방향','창가'][j]:'사진 '+(j+1)}</span>
  </button>)}
 </div>}/>
}

function Frame({floor:f,items,testing,seed,loading,edit,render,apply,i,gallery}:Props&{i:number;gallery:React.ReactNode}){
 const entry=surveys[f.id],study=materialStudy(f)
 const [pose,set]=useState(()=>rest(f,i)),[operation,mode]=useState<'시점 이동'|'집기 이동'>('시점 이동')
 const [view,tab]=useState(entry?'사진 3D':'배치도')
 const [status,load]=useState('준비 중'),[retry,reload]=useState(0),[planLost,missing]=useState(false)
 const canvas=useRef<HTMLCanvasElement>(null),api=useRef<ReturnType<typeof install>|null>(null)
 const drag=useRef<{x:number;y:number;p:Pose}|null>(null)
 const current=useRef(pose);current.current=pose
 const ready=status==='완료',active=view==='사진 3D'
 useEffect(()=>{
   if(!entry||loading)return
   let live=true
   load('준비 중')
   source(f,i).then(data=>{
    if(!live)return
    api.current=install(canvas.current!,f,i,items,data)
    api.current.draw(current.current);load('완료')
   }).catch(()=>{if(live)load('실패')})
   return ()=>{live=false;api.current?.dispose();api.current=null}
 },[f,i,items,loading,retry,entry])
 useEffect(()=>{
   const frame=requestAnimationFrame(()=>api.current?.draw(pose))
   return ()=>cancelAnimationFrame(frame)
 },[pose])
 const patch=(p:Partial<Pose>)=>set(x=>({...x,...p}))
 const capture=()=>{
   if(!ready||!api.current||!canvas.current)return
   api.current.draw({...pose,wire:false})
   apply(canvas.current.toDataURL('image/jpeg',.96))
 }
 return <div className="studyGrid">
  <section className="studyMain">
   <div className="studyTabs">
    {['사진 3D','원본 사진','배치도'].map(s=><button key={s} className={s===view?'on':''} aria-pressed={s===view} onClick={()=>tab(s)} disabled={!entry&&s!=='배치도'}>{s}</button>)}
    {active&&<button className="wire" aria-pressed={pose.wire} onClick={()=>patch({wire:!pose.wire})}><Layers3/>입체 구조</button>}
   </div>
   <div className="studyStage">
    <canvas key={retry+'-'+loading} ref={canvas} aria-label="공간 사진 입체 미리보기" style={{display:active&&ready?'block':'none'}}
     onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,p:pose}}}
     onLostPointerCapture={()=>{drag.current=null}}
     onPointerMove={e=>{
       if(!drag.current||!e.currentTarget.hasPointerCapture(e.pointerId))return
       const {p,x,y}=drag.current,box=e.currentTarget.getBoundingClientRect()
       const dx=(e.clientX-x)/box.width,dy=(e.clientY-y)/box.height
       if(operation==='시점 이동')patch({x:cap(p.x-dx*4,-1,1),y:cap(p.y+dy*4,-1,1)})
       else patch({u:cap(p.u+dx,.08,.92),v:cap(p.v+dy,lens(f,i,1).horizon+.055,.976)})
     }}/>
    {active&&!ready&&(status==='실패'?<div role="alert">사진 또는 3D 가속을 사용할 수 없습니다. <button onClick={()=>reload(retry+1)}>다시 시도</button></div>:<p>사진과 입체 구조를 불러오는 중…</p>)}
    {view==='원본 사진'&&entry&&<img src={asset(entry.files[i])} alt={f.venue+' 현장 사진 '+(i+1)}/>}
    {view==='배치도'&&<Plan floor={f} items={items} active="" choose={noop} move={noop} done={noop} underlay={!planLost} onError={()=>missing(true)}/>}
   </div>
   <div className="studyNote">{active?<><Move/>{operation==='시점 이동'?'화면을 끌어 가까운 면과 먼 면의 움직임을 비교하세요.':'집기 전체를 끌어 바닥에 맞추세요. 도면 좌표는 유지됩니다.'}</>:view==='배치도'?planLost?'원본 도면 로드 실패 · 배치 경계만 표시합니다.':f.front?'외부 치수와 통로는 기획용 가정값입니다.':'현재 기획의 배치도입니다. 3D 편집에서 수정할 수 있습니다.':'촬영 당시의 설치물과 광고가 포함될 수 있습니다.'}</div>
   {gallery}
  </section>
  <aside className="studySettings">
    <div><div className="studyLabel"><Camera/>{entry?'현장 사진 '+(i+1)+' / '+study.count:'가상 외부'}</div>
     <h3>{f.venue} · {f.name}</h3>
     <small>{f.front?'외부 치수 가정':f.approximate?'도면 축척 추정':'도면 기준선 적용'} · 집기 {items.length}개</small></div>
    {!entry?<p>등록된 외관 사진이 없어 가상 외부만 제공합니다. 실내 탭에서 현장 사진을 확인하세요.</p>:<>
     {entry.uncertain&&<strong>사진에 층 표기가 없어 연결한 층은 추정입니다.</strong>}
     {active&&<>
     <div className="studyTabs">{(['시점 이동','집기 이동'] as const).map(op=><button key={op} className={operation===op?'on':''} disabled={op==='집기 이동'&&(!items.length||!pose.show)} onClick={()=>mode(op)}>{op}</button>)}
     <button aria-label="구도 초기화" title="구도 초기화" onClick={()=>{set(rest(f,i));mode('시점 이동')}}><RotateCcw/></button></div>
     {items.length>0?<><div className="studyChecks">
      <label><input type="checkbox" checked={pose.show} onChange={e=>{patch({show:e.target.checked});mode('시점 이동')}}/>집기 표시</label>
      <label title="추정한 깊이에 따라 일부가 가려질 수 있습니다."><input type="checkbox" disabled={!pose.show} checked={pose.occlude} onChange={e=>patch({occlude:e.target.checked})}/>가림 추정</label>
     </div>
     {(['size','yaw','ev'] as const).map((k,n)=><label className="studyRange" key={k}>{['배치 크기','방향','집기 밝기'][n]}
       <input type="range" min={[.32,-180,.2][n]} max={[1.75,180,1.7][n]} step={[.01,1,.01][n]} disabled={!pose.show} value={pose[k]} onChange={e=>patch({[k]:Number(e.target.value)})}/>
       <span>{k==='yaw'?pose[k]+'°':Math.round(pose[k]*100)+'%'}</span></label>)}</>:<p>이 구역에는 집기가 없습니다. 3D 편집에서 집기를 추가해 보세요.</p>}
     </>}
     <small>사진마다 보이는 면의 깊이를 추정합니다. 촬영 위치와 집기 크기는 눈으로 맞춰 주세요. 가려진 면은 복원되지 않습니다.</small>
    </>}
    <a href={venueUrl(f)} target="_blank" rel="noreferrer">더위클리 공간 원문 ↗</a>
    {testing&&!items.length&&<button onClick={seed}>이 구역에 예시 배치</button>}
    <div className="studyActions">
      <button onClick={edit}>3D 편집</button><button disabled={loading} onClick={render}>실사 렌더</button>
      {entry&&items.length>0&&<button className="primary" disabled={!active||!ready||!pose.show||pose.wire} onClick={capture}>기획서에 합성 추가</button>}
    </div>
    {testing&&<small className="studyReset">테스트 전용 · 새로고침하면 예시로 돌아갑니다. 배치는 편집 화면에서 사본으로 저장할 수 있습니다.</small>}
  </aside>
 </div>
}
