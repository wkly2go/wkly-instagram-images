import {useEffect,useRef,useState} from 'react'
import * as T from 'three'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import {Layer} from './catalog'
import {asset,facade} from './places'
import {street} from './grounds'
import {fronts} from './frontage'
import {build,clear} from './fixtures'
import {radians,type Floor,type Item} from './geometry'
import {library as models} from './archive'
import {CasePhoto} from './photos'

function shadow(){
 const c=document.createElement('canvas');c.width=c.height=128
 const ctx=c.getContext('2d')!,grad=ctx.createRadialGradient(64,64,0,64,64,64)
 grad.addColorStop(0,'#181409d9');grad.addColorStop(.63,'#25180792');grad.addColorStop(1,'#25180700')
 ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
 return new T.CanvasTexture(c)
}

export default function Onsite({floor,items,active,close,apply}:{floor:Floor;items:Item[];active:string;close:()=>void;apply:(src:string)=>void}){
 const exterior=!!(floor.front&&(street(floor)||floor.backdrop))
 const locationPhotos:Record<string,string>={'v1-fp3':'72d6758e1f1c2.jpg','v7-fprf':'a0ffe2bcbc237.jpg','v2-plan1out':'1bda297c99b63.jpg','v2-plan2out':'f9098cd8c07c7.jpg'}
 const linked=locationPhotos[floor.id]
 const corners=street(floor)&&!floor.customPhoto?fronts[floor.post][4]:null
 const anchor=corners?[(corners[4]+corners[6])/200,Math.min(.939,(corners[5]+corners[7])/200+.03)]:[.5,floor.openAir?.83:.61]
 const [id,pick]=useState(active||items.find(i=>i.k==='desk')?.id||items[0].id)
 const [zoom,scale]=useState(exterior?1:.68),[ev,expose]=useState(.8),[yaw,turn]=useState(exterior?0:24),[tilt,pitch]=useState(exterior?5:13)
 const [all,together]=useState(false),[photo,upload]=useState(''),[point,place]=useState(anchor)
 const [warning,alert]=useState(''),[ready,enable]=useState(false)
 const target=items.find(i=>i.id===id)!,site=facade(floor)!
 const model=models.find(m=>m.k===target.k)!
 const canvas=useRef<HTMLCanvasElement>(null)
 const draw=useRef<()=>void>(()=>{}),params=useRef({zoom,ev,yaw,tilt,point})
 params.current={zoom,ev,yaw,tilt,point}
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
     const generator=new T.PMREMGenerator(r),studio=new RoomEnvironment(),env=generator.fromScene(studio,.04)
     studio.dispose();generator.dispose();scene.environment=env.texture;scene.environmentIntensity=.66
     const set=new T.Group(),contact=shadow()
     for(const i of all?items:[target]){
       const unit=build(i,!all||items.length<=6)
       unit.position.set((i.x-target.x)/1000,0,(i.y-target.y)/1000)
       unit.rotation.y=all?-radians(i.angle):0
       set.add(unit)
       const shade=new T.Mesh(new T.PlaneGeometry(i.w*.00165,i.d*.0018),new T.MeshBasicMaterial({map:contact,transparent:true,depthWrite:false}))
       shade.rotation.order='YXZ';shade.rotation.x=-Math.PI/2;shade.rotation.y=unit.rotation.y
       shade.position.copy(unit.position);shade.position.y=.004;set.add(shade)
     }
     const bounds=new T.Box3().setFromObject(set),center=bounds.getCenter(new T.Vector3()),extent=bounds.getSize(new T.Vector3())
     for(const child of set.children){child.position.x-=center.x;child.position.z-=center.z}
     const span=all?Math.max(1.5,Math.hypot(extent.x,extent.z)):Math.max(1,target.w/1000)
     const ground=new T.Mesh(new T.PlaneGeometry(200,200),new T.ShadowMaterial({opacity:.245,depthWrite:false}))
     ground.rotation.x=-Math.PI/2;ground.receiveShadow=true
     const sun=new T.DirectionalLight('#fff1de',2.05)
     sun.position.set(6,9,4);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
     const edge=span*.85+1
     Object.assign(sun.shadow.camera,{left:-edge,right:edge,top:edge,bottom:-edge,near:.02,far:150});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.005
     const fill=new T.HemisphereLight('#f4f6ff','#f1d8bd',.91)
     scene.add(ground,set,sun,fill)
     draw.current=()=>{
       const {yaw,tilt,zoom,ev,point}=params.current
       set.rotation.y=radians(-yaw)
       const projection=corners&&floor.front&&!photo?(floor.front.width/1000)*H/W/(2*Math.tan(radians(43/2))*Math.max(.35,(corners[4]-corners[6])/100)):0
       const distance=projection?Math.max(extent.y*2.65,projection)/zoom:Math.max(span*1.7*H/W,extent.y*2.7)/(all?zoom*1.33:zoom)
       camera.position.set(0,Math.sin(radians(tilt))*distance+center.y,Math.cos(radians(tilt))*distance)
       camera.lookAt(0,center.y,0)
       camera.clearViewOffset();camera.updateMatrixWorld()
       const groundY=floor.openAir?(1-new T.Vector3(0,0,0).project(camera).y)/2:.5
       camera.setViewOffset(W,H,(.5-point[0])*W,(groundY-point[1])*H,W,H)
       r.toneMappingExposure=ev;r.render(scene,camera)
       ctx.drawImage(src,0,0,W,H);ctx.drawImage(r.domElement,0,0,W,H)
     }
     dispose=()=>{draw.current=()=>{};clear(scene);contact.dispose();sun.shadow.dispose();env.dispose();r.dispose();r.forceContextLoss()}
     draw.current();enable(true)
    }catch{alert('그래픽 가속 또는 사진 파일을 확인하세요.')}
   }
   if(!photo&&!exterior&&floor.openAir&&!linked)alert('구역 사진을 직접 선택하세요.')
   else src.src=photo||(exterior?(floor.backdrop||asset(site.photo)):asset(linked||site.inside))
   return ()=>{src.onload=src.onerror=null;dispose()}
 },[site,items,all,target,photo])
 useEffect(()=>{const token=requestAnimationFrame(()=>draw.current());return ()=>cancelAnimationFrame(token)},[yaw,tilt,zoom,ev,point])
 return <Layer title="현장 사진에 3D 배치" close={close}>
 <div className="xpLayout">
 <section className="xpMain">
  <div className="adStage"><canvas className="photoStage" aria-label={floor.openAir?'외부 사진과 집기':'실내 사진과 집기'} ref={canvas}
    onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current=[e.clientX,e.clientY,...point]}}
    onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return
     const b=e.currentTarget.getBoundingClientRect(),[x,y,u,v]=drag.current,cap=(n:number)=>Math.max(0,Math.min(1,n))
     place([cap(u+(e.clientX-x)/b.width),cap(v+(e.clientY-y)/b.height)])
    }}/></div>
  <div className="xpCaption">{warning||'사진 위에서 끌어 위치를 맞추세요. 도면의 원래 위치는 유지됩니다.'}
  <button onClick={()=>{turn(exterior?0:24);pitch(exterior?5:13);place(anchor);scale(exterior?1:.68);expose(.8)}}>구도 초기화</button></div>
 </section>
 <aside className="xpSide">
   <h3>{site.venue}</h3>
   <small>{photo?'직접 올린 사진':floor.openAir?linked?'더위클리 옥외 공간 참고 사진입니다.':exterior?'건물 앞 참고 사진입니다.':'해당 구역의 사진을 직접 선택하세요.':'더위클리 공간의 대표 실내 사진입니다. 선택한 층과 다를 수 있습니다.'} 원근과 크기는 눈으로 맞추는 합성 시안입니다.</small>
   <div className="uploads"><label>촬영한 {floor.openAir?'외부':'실내'} 사진 선택<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
    const f=e.target.files?.[0];if(!f)return
    if(f.size>20000000||!/^image\/(png|jpeg|webp)$/.test(f.type)){alert('20MB 이하의 JPG·PNG·WebP를 선택하세요.');return}
    upload(URL.createObjectURL(f))}}/></label>{photo&&<button onClick={()=>upload('')}>원본</button>}</div>
   <div className="xpButtons"><button className={all?'':'on'} onClick={()=>together(false)}>한 개</button><button className={all?'on':''} onClick={()=>together(true)}>전체 배치</button></div>
   {!all&&<div className="compare"><CasePhoto model={model}/><select aria-label="사진에 올릴 집기" value={id} onChange={e=>pick(e.target.value)}>{items.map((v,j)=><option key={v.id} value={v.id}>{j+1} · {models.find(m=>m.k===v.k)?.name}</option>)}</select></div>}
   <label>크기 {Math.round(zoom*100)}%<input type="range" min=".25" max="2" step=".01" value={zoom} onChange={e=>scale(+e.target.value)}/></label>
   <label>회전 {yaw}°<input type="range" min="-180" max="180" value={yaw} onChange={e=>turn(+e.target.value)}/></label>
   <label>카메라 각도 {tilt}°<input type="range" min="0" max="60" value={tilt} onChange={e=>pitch(+e.target.value)}/></label>
   <label>밝기 {ev}<input type="range" min=".2" max="1.8" step=".01" value={ev} onChange={e=>expose(+e.target.value)}/></label>
   <button className="primary" disabled={!ready} onClick={()=>{const a=document.createElement('a');a.download=site.venue+'-사진합성.png';a.href=canvas.current!.toDataURL();a.click()}}>합성 PNG 저장</button>
   <button disabled={!ready} onClick={()=>apply(canvas.current!.toDataURL('image/jpeg',.95))}>기획서에 합성 추가</button>
 </aside>
 </div></Layer>
}
