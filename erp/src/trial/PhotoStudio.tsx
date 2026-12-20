import {useEffect,useMemo,useRef,useState} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import VisionWorker from './vision.worker?worker&inline'
import {useCases} from './useCases'
import {validImage,categories,pageSize,searchCases,type Card} from './gallery'
import {analyze,dimensions,forms,footprintXY,texture,fallback,clamp,type Crop,type Form,type Vision} from './scan'
import {fromScan,make,finishes,takeoff,examples,type Example} from './catalog'
import {buildDisplay} from './model'

const all:Crop=[0,0,1,1]
const sourceOf=(c:Card)=>validImage(c.img)?'https://cdn.imweb.me/thumbnail/'+c.img:''
function download(blob:Blob,file:string){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=file;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
function nearest(tint:string){
 const rgb=(s:string)=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16))
 const a=rgb(tint),errors=finishes.map(f=>rgb(f.color).reduce((s,x,i)=>s+(x-a[i])**2,0))
 return errors.indexOf(Math.min(...errors))
}
function Preview({model}:{model:Example}){
 const ref=useRef<HTMLCanvasElement>(null),[issue,error]=useState('')
 useEffect(()=>{
   const c=ref.current!,w=model.w/1000,h=model.h/1000,d=model.d/1000
   let renderer:T.WebGLRenderer
   try{renderer=new T.WebGLRenderer({canvas:c,antialias:true,alpha:true})}catch{error('이 기기의 3D 가속을 확인하세요.');return}
   const scene=new T.Scene(),kit=buildDisplay(make(model,'view',0,0),w,d,h)
   const camera=new T.PerspectiveCamera(32,1.3,.005,250),span=Math.max(w/1.16,d,h)
   camera.position.set(1.1*span,.5*h+.62*span,2.23*span)
   const controls=new OrbitControls(camera,c)
   controls.target.set(0,h/2,0);controls.update()
   renderer.setSize(650,500,false)
   const gl=renderer.getContext();gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
   const room=new RoomEnvironment(),gen=new T.PMREMGenerator(renderer),env=gen.fromScene(room)
   scene.environment=env.texture;scene.environmentIntensity=.79
   room.dispose();gen.dispose()
   scene.add(kit.body)
   const key=new T.DirectionalLight(0xfff8ec,1.45)
   key.position.set(-2,4,3);scene.add(key)
   const draw=()=>renderer.render(scene,camera)
   controls.addEventListener('change',draw);draw()
   return ()=>{controls.dispose();kit.free();env.dispose();renderer.resetState();gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);renderer.dispose()}
 },[model])
 return <>{issue&&<small>{issue}</small>}<canvas aria-label="3D 변환 결과" ref={ref}/></>
}
async function exportGlb(model:Example){
 const {GLTFExporter}=await import('three/examples/jsm/exporters/GLTFExporter.js')
 const kit=buildDisplay(make(model,'export',0,0),model.w/1000,model.d/1000,model.h/1000)
 try{
  kit.body.name=model.name
  kit.body.updateMatrixWorld(true)
  const buf=await new GLTFExporter().parseAsync(kit.body,{binary:true})
  download(new Blob([buf as ArrayBuffer],{type:'model/gltf-binary'}),'ARTERIOR-'+model.name+'.glb')
 }finally{kit.free()}
}
function pixelsOf(image:HTMLImageElement){
 const canvas=document.createElement('canvas'),scale=Math.min(1,620/Math.max(image.naturalHeight,image.naturalWidth))
 canvas.width=Math.max(2,Math.round(image.naturalWidth*scale));canvas.height=Math.max(2,Math.round(image.naturalHeight*scale))
 const ctx=canvas.getContext('2d')!;ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height)
 return ctx.getImageData(0,0,canvas.width,canvas.height)
}
const recommended=[175262918,175262977,175262932,175262958,175262950,175262973,175262975,175262931]
// Start with the intended object region in crowded reference photos. The operator can reset to the full frame.
const focus:Record<number,Crop>={175262977:[.33,.321,.74,.94],175262932:[.08,.035,.91,.93],175262958:[.158,.016,.841,.975],175262950:[.10,.08,.91,.98]}

const order=(a:Card)=>recommended.includes(a.post)?recommended.indexOf(a.post):100
export default function PhotoStudio({choose,close}:{choose:(e:Example)=>void;close:()=>void}){
 const {cards,status:browse,working,refresh}=useCases()
 const [current,set]=useState<Card|null>(null)
 const [group,filter]=useState(''),[sort,arrange]=useState('recommended')
 const [page,go]=useState(1),[search,query]=useState('')
 const [image,show]=useState(''),[state,note]=useState(''),[v,setV]=useState<Vision|null>(null)
 const [windowBox,crop]=useState<Crop>(all),[drag,draw]=useState<Crop|null>(null),start=useRef<number[]|null>(null)
 const [width,change]=useState(1000),[depth,setD]=useState(0),[height,setH]=useState(0)
 const [form,mode]=useState<Form|'auto'|'fit'>('auto'),[mat,select]=useState(-1),[print,graphic]=useState(false)
 const [limit,cut]=useState(112),[exact,whole]=useState(false)
 const [name,edit]=useState(''),[problem,fail]=useState('')
 const worker=useRef<Worker|null>(null),seq=useRef(0),local=useRef('')
 function reset(){crop(all);cut(112);whole(false);mode('auto');select(-1);change(1000);setD(0);setH(0)}
 useEffect(()=>()=>{seq.current++;worker.current?.terminate();if(local.current)URL.revokeObjectURL(local.current)},[])
 const open=(card:Card,file?:File)=>{
   if(local.current){URL.revokeObjectURL(local.current);local.current=''}
   const id=++seq.current
   set(card);reset();setV(null)
   const base=examples.find(e=>e.post===card.post)
   const fit=!!base&&!['island','sign'].includes(base.id)
   if(focus[card.post])crop(focus[card.post])
   if(fit)mode('fit')
   graphic(!!card.post&&!fit);edit(base?.name??card.group+' 집기');fail('');note('사진 여는 중…')
   const url=file?(local.current=URL.createObjectURL(file)):sourceOf(card)
   const img=new Image();img.crossOrigin='anonymous';img.referrerPolicy='no-referrer'
   const error=()=>{if(seq.current===id){note('');fail('사진을 읽지 못했습니다. 다른 사진이나 JPG·PNG·WebP 파일을 선택해 주세요.')}}
   img.onerror=error
   img.onload=()=>{
     if(seq.current!==id)return
     let pixels:ImageData
     try{pixels=pixelsOf(img)}catch{error();return}
     const simple=()=>{if(seq.current===id){setV(fallback(pixels));note('AI 연결 실패 · 간편 윤곽 모드로 전환했습니다. 사진에서 영역을 지정하세요.');mode('panel')}}
     try{
       if(!worker.current)worker.current=new VisionWorker()
       const w=worker.current
       w.onerror=()=>{w.terminate();worker.current=null;simple()}
       w.onmessage=({data})=>{
         if(seq.current!==id||data.id!==id)return
         if(data.step){note(data.step);return}
         if(data.error){simple();return}
         setV({pixels,mask:data.mask,z:data.z,ai:true});note('윤곽과 깊이 분석 완료')
       }
       const localData=(globalThis as typeof globalThis & {studioModelData?:()=>unknown}).studioModelData
       w.postMessage({id,pixels,root:location.origin+'/studio-ai/',binary:localData?.()})
     }catch{simple()}
   }
   show(url);img.src=url
 }
 const result=useMemo(()=>v&&current?analyze(v,current,windowBox,limit,exact):null,[v,current,windowBox,limit,exact])
 const match=examples.find(e=>e.post===current?.post)
 const model=useMemo(()=>{
   if(!result||!v)return null
   const kind=form==='auto'||form==='fit'?result.scan.form:form
   if(form==='fit'&&match){
     const w=clamp(width,50,20000)
     const h=height||clamp(Math.round(w*result.ratio),50,20000)
     return {...match,name:name||match.name,w,d:depth||Math.round(w*match.d/match.w),h,mat:mat<0?match.mat:mat}
   }
   const scan={...result.scan,form:kind,print:print?texture(v,result.scan):undefined}
   const dims=dimensions(result.ratio,width,result.depth,kind)
   return fromScan(scan,dims.w,depth||dims.d,height||dims.h,mat<0?nearest(scan.tint):mat,name.trim()||'사진 집기')
 },[result,v,form,width,depth,height,mat,name,print,match])
 const outline=useMemo(()=>{
   if(!model)return ''
   if(!model.scan)return (model.shape==='round'?Array.from({length:64},(_,i)=>[(1+Math.cos(i*Math.PI/32))*model.w/2,(1+Math.sin(i*Math.PI/32))*model.d/2]):[[0,0],[model.w,0],[model.w,model.d],[0,model.d]]).map(a=>a.join(',')).join(' ')
   return footprintXY(model.scan,model.w,model.d).map(p=>p.map(n=>Number(n.toFixed(2))).join(',')).join(' ')
 },[model])
 const drawBox=drag??windowBox
 const edge=result?.scan.edges,n=edge?edge.length/2-1:0
 const coord=(el:SVGSVGElement,x:number,y:number)=>{const b=el.getBoundingClientRect();return [clamp((x-b.left)/b.width),clamp((y-b.top)/b.height)]}
 const points=edge&&result?Array.from({length:2*(n+1)},(_,i)=>i<=n?i:3*n+2-i).map(j=>{
   const [a,b,c,d]=result.scan.crop,k=j%(n+1)
   return [100*(a+(c-a)*edge[k*2+Number(j>n)]/1000),100*(b+(d-b)*k/n)].join(',')
 }).join(' '):''
 const back=()=>{seq.current++;set(null);setV(null);fail('');note('')}
 const filtered=useMemo(()=>{
   const hits=searchCases(cards,search,group)
   if(sort==='recommended')hits.sort((a,b)=>order(a)-order(b))
   if(sort==='recent')hits.sort((a,b)=>b.img.slice(0,8).localeCompare(a.img.slice(0,8)))
   if(sort==='brand')hits.sort((a,b)=>a.brand.localeCompare(b.brand,'ko'))
   return hits
 },[cards,group,search,sort])
 const groups=useMemo(()=>{
   const counts=new Map<string,number>()
   for(const c of cards)counts.set(c.group,(counts.get(c.group)??0)+1)
   return Array.from(new Set([...categories,...counts.keys()])).filter(k=>counts.has(k)).map(k=>[k,counts.get(k)] as const)
 },[cards])
 const total=Math.max(1,Math.ceil(filtered.length/pageSize)),shown=Math.min(page,total)
 const visible=filtered.slice((shown-1)*pageSize,shown*pageSize)
 const clear=()=>{query('');filter('');go(1)}
 const preset=(f:Form|'auto'|'fit')=>{mode(f);setD(0);select(-1);graphic(f!=='fit'&&!!current?.post)}
 return <div className="trial-shade"><section className="trial-modal scan" role="dialog" aria-label="사진 자동 모델링">
  <div className="studio-title"><h2>사진 → 2D·3D</h2>{current&&<button onClick={back}>← 사진 목록</button>}<button onClick={close}>닫기</button></div>
  {!current?<><p>더위클리 사진을 누르면 물체의 윤곽과 상대 깊이를 분석합니다. 처음에는 약 43MB의 분석 파일을 받습니다.</p>
   <div className="scan-toolbar case-filters">
    <input type="search" value={search} onChange={e=>{query(e.target.value);go(1)}} placeholder="전체 사례에서 브랜드·분류 검색" aria-label="사진 검색"/>
    <select aria-label="사례 분류" value={group} onChange={e=>{filter(e.target.value);go(1)}}>
      <option value="">전체 분류 ({cards.length.toLocaleString('ko-KR')})</option>{groups.map(([k,n])=><option key={k} value={k}>{k} ({n})</option>)}
    </select>
    <select aria-label="사진 정렬" value={sort} onChange={e=>{arrange(e.target.value);go(1)}}>
     <option value="recommended">추천순</option><option value="recent">사진 최신순</option><option value="brand">브랜드순</option><option value="board">홈페이지순</option>
    </select>
    <label className="file-link">내 사진 열기<input type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={e=>{
     const f=e.target.files?.[0];if(!f)return
     if(f.size>16e6||!['image/png','image/jpeg','image/webp'].includes(f.type)){fail('16MB 이하 JPG·PNG·WebP를 선택하세요.');return}
     open({post:0,group:'사진',brand:'개인 사진',img:''},f)
    }}/></label>
   </div>
   <div className="case-results">
     <strong>{filtered.length.toLocaleString('ko-KR')}장</strong>
     {(group||search)&&<button onClick={clear}>검색 초기화</button>}
     <small role="status">{browse}</small>{refresh&&<button disabled={working} onClick={refresh}>전체 갱신</button>}
     <div className="case-pages">
       <button disabled={shown<=1} onClick={()=>go(shown-1)}>이전</button>
       <select aria-label="사례 페이지" value={shown} onChange={e=>go(+e.target.value)}>{Array.from({length:total},(_,i)=><option key={i} value={i+1}>{i+1} / {total}쪽</option>)}</select>
       <button disabled={shown>=total} onClick={()=>go(shown+1)}>다음</button>
     </div>
   </div>
   <small>이 기기에서 분석하며 원본은 업로드하지 않습니다. 대상이 정면에 크게 보이는 사진을 고르세요.</small>
   {!visible.length&&<p className="scan-empty">일치하는 사진이 없습니다. 분류나 검색어를 바꿔 보세요.</p>}
   <div className="scan-gallery" key={JSON.stringify([group,search,sort,shown])}>{visible.map(c=><button key={c.post} onClick={()=>open(c)}>
    <img src={sourceOf(c)} alt={c.brand} loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.alt='미리보기 불가 · '+c.brand}}/><b title={c.brand}>{c.brand}</b><small>{c.group} · 자동 변환 ↗</small></button>)}</div>
  </>:<>
   <p className="scan-note" role="status">{current.brand} · {state}</p>
   <div className="scan-stage">
    <div><b>01　사진과 감지 윤곽</b><div className="scan-source"><div>
      <img src={image} alt="분석 사진" draggable={false} referrerPolicy="no-referrer"/>
      {v&&<svg viewBox="0 0 100 100" preserveAspectRatio="none"
       onPointerDown={e=>{start.current=coord(e.currentTarget,e.clientX,e.clientY);e.currentTarget.setPointerCapture(e.pointerId)}}
       onPointerMove={e=>{const a=start.current;if(!a)return;const [u,t]=coord(e.currentTarget,e.clientX,e.clientY);draw([Math.min(a[0],u),Math.min(a[1],t),Math.max(a[0],u),Math.max(a[1],t)])}}
       onPointerCancel={()=>{start.current=null;draw(null)}}
       onPointerUp={()=>{start.current=null;if(drag&&drag[2]-drag[0]>.035&&drag[3]-drag[1]>.035){crop(drag);setH(0);setD(0)}draw(null)}}>
       <polygon points={points} fill="#71ffd02b" stroke="#50ffc3" strokeWidth=".7"/>
       <rect x={drawBox[0]*100} y={drawBox[1]*100} width={(drawBox[2]-drawBox[0])*100} height={(drawBox[3]-drawBox[1])*100} fill="none" stroke="white" strokeWidth=".5" strokeDasharray="2 1"/>
      </svg>}
    </div></div></div>
    {model&&<><div><b>02　2D 평면 · mm</b><div className="scan-top">
       <svg viewBox={[-model.w*.09,-model.d*.1,model.w*1.18,model.d*1.2].join(' ')}><polygon points={outline} fill={finishes[model.mat].color} stroke="#132f28" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></svg>
       <span>{model.w} × {model.d}</span></div></div>
      <div><b>03　3D · 드래그 회전</b><Preview model={model}/></div></>}
   </div>
   {model&&result&&<>
   <div className="scan-toolbar">
    <button onClick={reset}>전체 사진으로</button>
    <label><input type="checkbox" checked={exact} onChange={e=>whole(e.target.checked)}/>선택 영역 전체</label>
    <label>윤곽 감도 <input type="range" min="15" max="230" value={255-limit} disabled={exact} onChange={e=>cut(255-Number(e.target.value))}/></label>
    <span>사진을 드래그하면 대상 범위가 바뀝니다.</span>
   </div>
   {result.weak&&<strong className="scan-alert">윤곽 구분이 어렵습니다. 원하는 대상만 드래그해 주세요.</strong>}
   <div className="scan-fields">
    <label>이름<input value={name} maxLength={50} onChange={e=>edit(e.target.value)}/></label>
    <label>형상<select value={form} onChange={e=>preset(e.target.value as Form|'auto'|'fit')}>{match&&<option value="fit">사례 부품 맞춤</option>}<option value="auto">자동 · {forms[result.scan.form]}</option>{Object.entries(forms).map(([k,val])=><option key={k} value={k}>{val}</option>)}</select></label>
    <label>재료<select value={model.mat} onChange={e=>select(+e.target.value)}>{finishes.map((f,i)=><option key={f.id} value={i}>{f.name}</option>)}</select></label>
    {(['w','d','h'] as const).map(k=><label key={k}>{k==='w'?'기준 폭':k==='d'?'깊이':'높이'} (mm)<input type="number" min={k==='w'?50:10} max="20000" value={(k==='w'?width:model[k])||''} onFocus={e=>e.target.select()} onChange={e=>{const n=clamp(Math.round(+e.target.value),0,20000);if(k==='w'){change(n);setH(0);setD(0)}else if(k==='d')setD(n);else setH(n)}}/></label>)}
   </div>
   {form==='fit'?<small>감지한 사진의 폭·높이 비율로 등록 집기 모델을 맞췄습니다. 깊이 비율과 부품은 사례 표준값입니다. 직접 형상을 만들려면 형상에서 윤곽 + 깊이를 고르세요.</small>:<label className="photo-consent"><input type="checkbox" checked={print} onChange={e=>graphic(e.target.checked)}/>전면에 사진 색상·무늬 포함 · 배치하면 축소된 질감도 도면에 저장됩니다.</label>}
   <small>초기 폭은 1,000mm로 가정합니다. 기준 폭을 바꾸면 높이와 깊이를 다시 추정합니다. 보이지 않는 뒷면, 깊이와 실제 재료는 실측 후 보정하세요.</small>
   <div className="scan-toolbar footer">
    <b>예시 견적　{takeoff(make(model,'draft',0,0)).reduce((s,x)=>s+x.amount,0).toLocaleString('ko-KR')}원</b>
    <button onClick={()=>download(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="'+model.w+'mm" height="'+model.d+'mm" viewBox="0 0 '+model.w+' '+model.d+'"><polygon points="'+outline+'" stroke="#222" stroke-width="1" fill="'+finishes[model.mat].color+'"/></svg>'],{type:'image/svg+xml'}),'ARTERIOR-평면.svg')}>2D SVG</button>
    <button onClick={()=>void exportGlb(model).catch(()=>fail('GLB 저장 실패 · 화면을 다시 열어 주세요.'))}>3D GLB</button>
    <button disabled={width<50} className="trial-primary" onClick={()=>choose(model)}>도면에 놓기 →</button>
   </div></>}
   </>}
   {problem&&<p role="alert" className="scan-alert">{problem}</p>}
 </section></div>
}
