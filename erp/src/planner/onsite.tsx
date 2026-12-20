import {useEffect,useRef,useState} from 'react'
import * as T from 'three'
import {rig,receiver} from './radiance'
import {contact} from './contact'
import {Layer} from './catalog'
import {asset,facade} from './places'
import {street} from './grounds'
import {fronts} from './frontage'
import {build,clear} from './fixtures'
import {radians,type Floor,type Item} from './geometry'
import {library as models} from './archive'
import {CasePhoto} from './photos'

export default function Onsite({floor,items,active,close,apply,inline}:{inline?:boolean;floor:Floor;items:Item[];active:string;close:()=>void;apply?:(src:string)=>void}){
 const exterior=!!(floor.front&&(street(floor)||floor.backdrop))
 const locationPhotos:Record<string,string>={'v1-fp3':'72d6758e1f1c2.jpg','v7-fprf':'a0ffe2bcbc237.jpg','v2-plan1out':'1bda297c99b63.jpg','v2-plan2out':'f9098cd8c07c7.jpg'}
 const linked=locationPhotos[floor.id]
 const corners=street(floor)&&!floor.customPhoto?fronts[floor.post][4]:null
 const anchor=corners?[(corners[4]+corners[6])/200,Math.min(.939,(corners[5]+corners[7])/200+.03)]:[.5,floor.openAir?.83:.61]
 const [id,pick]=useState(active||items.find(i=>i.k==='desk')?.id||items[0].id)
 const [zoom,scale]=useState(exterior?1:.68),[ev,expose]=useState(.8),[yaw,turn]=useState(exterior?0:24),[tilt,pitch]=useState(exterior?5:13)
 const [gloss,reflect]=useState(floor.openAir?0:12),[cast,shadeLevel]=useState(100),[key,rotate]=useState(0)
 const [all,together]=useState(false),[photo,upload]=useState(''),[point,place]=useState(anchor)
 const [warning,alert]=useState(''),[ready,enable]=useState(false)
 const target=items.find(i=>i.id===id)!,site=facade(floor)!
 const model=models.find(m=>m.k===target.k)!
 const canvas=useRef<HTMLCanvasElement>(null)
 const draw=useRef<()=>void>(()=>{}),params=useRef({zoom,ev,yaw,tilt,point,cast,gloss,key})
 params.current={zoom,ev,yaw,tilt,point,cast,gloss,key}
 const drag=useRef<number[]>([])
 useEffect(()=>()=>{if(photo)URL.revokeObjectURL(photo)},[photo])
 useEffect(()=>{
   const out=canvas.current!,ctx=out.getContext('2d')!
   const src=new Image();src.crossOrigin='anonymous'
   enable(false);alert('')
   let dispose=()=>{}
   src.onerror=()=>alert('공간 사진을 불러오지 못했습니다. 직접 촬영한 사진을 선택하세요.')
   src.onload=()=>{
    try{
     const ratio=Math.min(1.65,1800/Math.max(src.width,src.height))
     const W=out.width=Math.round(src.width*ratio),H=out.height=Math.round(src.height*ratio)
     const r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
     r.setSize(W,H,false);r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap
     r.toneMapping=T.ACESFilmicToneMapping
     const scene=new T.Scene(),camera=new T.PerspectiveCamera(43,W/H,.01,600)
     const {sun,env,direction,fill,shadow,gain}=rig(floor,src)
     scene.environment=env;scene.environmentIntensity=.81*gain
     const set=new T.Group(),shades:T.Mesh[]=[]
     for(const i of all?items:[target]){
       const unit=build(i,!all||items.length<=6)
       unit.position.set((i.x-target.x)/1000,0,(i.y-target.y)/1000)
       unit.rotation.y=all?-radians(i.angle):0
       set.add(unit)
       const shade=contact(unit,i,!all||items.length<=6)
       shade.rotation.order='YXZ';shade.rotation.y=unit.rotation.y
       shade.position.x=unit.position.x;shade.position.z=unit.position.z;shades.push(shade)
     }
     const bounds=new T.Box3().setFromObject(set),center=bounds.getCenter(new T.Vector3()),extent=bounds.getSize(new T.Vector3())
     set.add(...shades)
     for(const child of set.children){child.position.x-=center.x;child.position.z-=center.z}
     const span=all?Math.max(1.5,Math.hypot(extent.x,extent.z)):Math.max(1,target.w/1000)
     const {plane:ground}=receiver(shadow,floor.openAir?.17:.57)
     const edge=Math.max(.6,Math.hypot(extent.x,extent.z)*.61+extent.y*.91)
     sun.position.copy(direction).multiplyScalar(3*edge)
     sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
     Object.assign(sun.shadow.camera,{left:-edge,right:edge,top:edge,bottom:-edge,near:.02,far:edge*6})
     sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.0025;sun.shadow.bias=-.00008
     scene.add(ground,set,sun,fill)
     const mirror=new T.PerspectiveCamera(43,W/H,.01,600)
     const reflection=document.createElement('canvas'),mirrorCtx=reflection.getContext('2d')!
     reflection.width=W;reflection.height=H
     draw.current=()=>{
       const {yaw,tilt,zoom,ev,point,cast,gloss,key}=params.current
       set.rotation.y=radians(-yaw)
       sun.position.copy(direction).applyAxisAngle(new T.Vector3(0,1,0),radians(key)).multiplyScalar(3*edge)
       ground.material.opacity=shadow*cast/100
       for(const m of shades)(m.material as T.MeshBasicMaterial).opacity=Math.min(1,cast/100)
       const projection=corners&&floor.front&&!photo?(floor.front.width/1000)*H/W/(2*Math.tan(radians(43/2))*Math.max(.35,(corners[4]-corners[6])/100)):0
       const distance=projection?Math.max(extent.y*2.65,projection)/zoom:Math.max(span*1.7*H/W,extent.y*2.7)/(all?zoom*1.33:zoom)
       camera.position.set(0,Math.sin(radians(tilt))*distance+center.y,Math.cos(radians(tilt))*distance)
       camera.lookAt(0,center.y,0)
       camera.clearViewOffset();camera.updateMatrixWorld()
       const groundY=floor.openAir?(1-new T.Vector3(0,0,0).project(camera).y)/2:.5
       camera.setViewOffset(W,H,(.5-point[0])*W,(groundY-point[1])*H,W,H)
       r.toneMappingExposure=ev
       ctx.drawImage(src,0,0,W,H)
       if(gloss>0){
         // A second camera below the floor shares the exact view offset.
         // Flip clip-space X, then attenuate and blur the reflected light.
         mirror.copy(camera);mirror.position.y*=-1
         mirror.up.set(0,-1,0);mirror.lookAt(0,-center.y,0)
         mirror.projectionMatrix.elements[0]*=-1
         mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
         ground.visible=false;shades.forEach(s=>s.visible=false)
         r.render(scene,mirror)
         ground.visible=true;shades.forEach(s=>s.visible=true)
         const contactY=(1-new T.Vector3(0,0,0).project(camera).y)*H*.5
         const fade=mirrorCtx.createLinearGradient(0,contactY-H*.04,0,contactY+H*.25)
         fade.addColorStop(0,'#fff');fade.addColorStop(.45,'#ffffff73');fade.addColorStop(1,'#ffffff00')
         mirrorCtx.clearRect(0,0,W,H);mirrorCtx.drawImage(r.domElement,0,0)
         mirrorCtx.globalCompositeOperation='destination-in';mirrorCtx.fillStyle=fade;mirrorCtx.fillRect(0,0,W,H)
         mirrorCtx.globalCompositeOperation='source-over'
         ctx.save();ctx.globalAlpha=gloss/100;ctx.filter='blur('+Math.max(1.5,H*(.0056-gloss*.00009))+'px)'
         ctx.drawImage(reflection,0,0);ctx.restore()
       }
       r.render(scene,camera)
       ctx.save();ctx.filter='blur('+Math.max(.25,H*.00041)+'px)';ctx.drawImage(r.domElement,0,0,W,H);ctx.restore()
     }
     dispose=()=>{draw.current=()=>{};clear(scene);sun.shadow.dispose();env.dispose();r.dispose();r.forceContextLoss()}
     draw.current();enable(true)
    }catch{alert('그래픽 가속 또는 사진 파일을 확인하세요.')}
   }
   if(!photo&&!exterior&&floor.openAir&&!linked)alert('구역 사진을 직접 선택하세요.')
   else src.src=photo||(exterior?(floor.backdrop||asset(site.photo)):asset(linked||site.inside))
   return ()=>{src.onload=src.onerror=null;dispose()}
 },[site,items,all,target,photo,inline])
 useEffect(()=>{const token=requestAnimationFrame(()=>draw.current());return ()=>cancelAnimationFrame(token)},[yaw,tilt,zoom,ev,point,cast,gloss,key])
 const stage=<canvas className="photoStage" aria-label={floor.openAir?'외부 사진과 집기':'실내 사진과 집기'} ref={canvas}
    onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current=[e.clientX,e.clientY,...point]}}
    onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return
     const b=e.currentTarget.getBoundingClientRect(),[x,y,u,v]=drag.current,cap=(n:number)=>Math.max(0,Math.min(1,n))
     const ratio=inline?Math.max(b.width/e.currentTarget.width,b.height/e.currentTarget.height):0
     place([cap(u+(e.clientX-x)/(ratio*e.currentTarget.width||b.width)),cap(v+(e.clientY-y)/(ratio*e.currentTarget.height||b.height))])
    }}/>
 if(inline)return <>{stage}{!ready&&<span role="status">{warning||"공간 사진에 3D 배치 중…"}</span>}</>
 return <Layer title="현장 사진에 3D 배치" close={close}>
 <div className="xpLayout">
 <section className="xpMain">
  <div className="adStage">{stage}</div>
  <div className="xpCaption">{warning||'사진 밝기·채광 추정 적용 · 끌어서 위치 조정'}
  <button onClick={()=>{turn(exterior?0:24);pitch(exterior?5:13);place(anchor);scale(exterior?1:.68);expose(.8);rotate(0);shadeLevel(100);reflect(floor.openAir?0:12)}}>구도 초기화</button></div>
 </section>
 <aside className="xpSide">
   <h3>{site.venue}</h3>
   <small>{photo?'직접 올린 사진':floor.openAir?linked?'더위클리 옥외 공간 참고 사진입니다.':exterior?'건물 앞 참고 사진입니다.':'해당 구역의 사진을 직접 선택하세요.':'더위클리 공간의 대표 실내 사진입니다. 선택한 층과 다를 수 있습니다.'} 원근과 크기는 눈으로 맞추는 합성 시안입니다.</small>
   <div className="uploads"><label>촬영한 {floor.openAir?'외부':'실내'} 사진 선택<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
    const f=e.target.files?.[0];if(!f)return
    if(f.size>20000000||!/^image\/(png|jpeg|webp)$/.test(f.type)){alert('20MB 이하의 JPG·PNG·WebP를 선택하세요.');return}
    upload(URL.createObjectURL(f))}}/></label>{photo&&<button onClick={()=>upload('')}>원본</button>}</div>
   {items.length>1&&<div className="xpButtons"><button className={all?'':'on'} onClick={()=>together(false)}>한 개</button><button className={all?'on':''} onClick={()=>together(true)}>전체 배치</button></div>}
   {!all&&<div className="compare"><CasePhoto model={model}/><select aria-label="사진에 올릴 집기" value={id} onChange={e=>pick(e.target.value)}>{items.map((v,j)=><option key={v.id} value={v.id}>{j+1} · {models.find(m=>m.k===v.k)?.name}</option>)}</select></div>}
   <label>크기 {Math.round(zoom*100)}%<input type="range" min=".25" max="2" step=".01" value={zoom} onChange={e=>scale(+e.target.value)}/></label>
   <label>회전 {yaw}°<input type="range" min="-180" max="180" value={yaw} onChange={e=>turn(+e.target.value)}/></label>
   <label>카메라 각도 {tilt}°<input type="range" min="0" max="60" value={tilt} onChange={e=>pitch(+e.target.value)}/></label>
   <label>밝기 {ev}<input type="range" min=".2" max="1.8" step=".01" value={ev} onChange={e=>expose(+e.target.value)}/></label>
   <label>광원 방향 {key===0?'사진 기준':key+'°'}<input type="range" min="-180" max="180" step="5" value={key} onChange={e=>rotate(+e.target.value)}/></label>
   <label>그림자 {cast}%<input type="range" min="0" max="160" value={cast} onChange={e=>shadeLevel(+e.target.value)}/></label>
   <label>바닥 반사 {gloss}%<input type="range" min="0" max="40" value={gloss} onChange={e=>reflect(+e.target.value)}/></label>
   <button className="primary" disabled={!ready} onClick={()=>{const a=document.createElement('a');a.download=site.venue+'-사진합성.png';a.href=canvas.current!.toDataURL();a.click()}}>합성 PNG 저장</button>
   {apply&&<button disabled={!ready} onClick={()=>apply(canvas.current!.toDataURL('image/jpeg',.95))}>기획서에 합성 추가</button>}
 </aside>
 </div></Layer>
}
