import {resolveFilm} from './resolve'
import {rig} from './radiance'
import {contact} from './contact'
import {useEffect,useRef,useState} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {RectAreaLightUniformsLib} from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import {GradientEquirectTexture,WebGLPathTracer} from 'three-gpu-pathtracer'
import {Layer} from './catalog'
import {loadFront,frontReady} from './outside'
import {photographedSide} from './elevations'
import {materialStudy} from './survey'
import {room} from './room'
import {clear} from './fixtures'
import {library as models} from './archive'
import {CasePhoto} from './photos'
import {caseUrl,inside,radians,type Item,type Floor} from './geometry'

// three-gpu-pathtracer 0.0.23 constructs _quad but its dispose() references _renderQuad.
function release(tracer?:WebGLPathTracer){
 if(!tracer)return
 const t=tracer as WebGLPathTracer&{_quad?:FullScreenQuad;_renderQuad?:FullScreenQuad;_lowResPathTracer?:{dispose:()=>void}}
 if(!t._renderQuad&&t._quad)t._renderQuad=t._quad
 t._lowResPathTracer?.dispose()
 t.dispose()
}
type Controller={run:(w:number,n:number)=>void;stop:()=>void;camera:(a:number)=>void;exposure:(n:number)=>void}
export default function Render({floor,items,active,close,apply}:{floor:Floor;items:Item[];active:string;close:()=>void;apply:(src:string)=>void}){
 const [prepared,prepare]=useState(frontReady(floor))
 useEffect(()=>{let active=true
   if(!prepared)void loadFront(floor).then(()=>{if(active)prepare(true)})
   return ()=>{active=false}
 },[floor])
 const [id,focus]=useState(active||items.find(i=>i.k==='desk')?.id||items[0]?.id||'')
 const study=materialStudy(floor)
 const [single,solo]=useState(false),[warm,light]=useState(false),[wood,finish]=useState(study.wood)
 const [message,note]=useState('장면 준비 중…'),[activeRender,busy]=useState(false),[ready,enable]=useState(false)
 const [width,size]=useState(1280),[count,samples]=useState(64),[ev,exposure]=useState(floor.openAir?.72:items.some(i=>i.k.startsWith('case-'))?.42:.44)
 const ref=useRef<HTMLCanvasElement>(null),ctrl=useRef<Controller|null>(null)
 const target=items.find(i=>i.id===id)
 const model=models.find(m=>m.k===target?.k)
 useEffect(()=>{
   if(!prepared)return
   const canvas=ref.current!
   let r:T.WebGLRenderer|undefined,pt:WebGLPathTracer|undefined,env:GradientEquirectTexture|undefined,orbit:OrbitControls|undefined
   let disposeExtras=()=>{}
   let raf=0,alive=true,running=false
   const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,16/9,.028,480)
   const denoise=resolveFilm(),quad=new FullScreenQuad(denoise)
   const stop=()=>{cancelAnimationFrame(raf);running=false;busy(false);if(orbit)orbit.enabled=true}
   function fail(){stop();note('고화질 계산을 완료할 수 없습니다. 해상도를 낮추거나 그래픽 가속을 확인하세요.')}
   try{
    r=new T.WebGLRenderer({canvas,preserveDrawingBuffer:true,antialias:true,powerPreference:'high-performance'})
    const renderer=r
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=ev
    renderer.setSize(1280,720,false);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
    RectAreaLightUniformsLib.init()
    const sorted=target?[target,...items.filter(t=>t!==target)]:items
    const {g,lights,h,center,outline,extent}=room(floor,sorted,warm,wood,single?target:undefined)
    scene.add(g,...lights)
    env=new GradientEquirectTexture(256)
    env.topColor.set(floor.openAir?(warm?'#efa678':'#6dace1'):'#bdd7f5');env.bottomColor.set('#fff7e7');env.update()
    env.mapping=T.EquirectangularReflectionMapping;scene.environment=scene.background=env;scene.environmentIntensity=warm?.45:.82
    const focus=new T.Vector3(single||!target?center.x:target.x/1000,target?target.h/2000:1,single||!target?center.z:target.y/1000)
    const {sun,direction,fill,env:previewEnv}=rig(floor,undefined,warm)
    const previewShadows=new T.Group()
    const fixtures=g.children.filter(child=>child.userData.id)
    for(const mesh of fixtures){
      const i=sorted.find(row=>row.id===mesh.userData.id)
      if(!i)continue
      const foot=contact(mesh as T.Group,i,sorted.length<10)
      foot.position.x=mesh.position.x;foot.position.z=mesh.position.z
      foot.rotation.order='YXZ';foot.rotation.y=mesh.rotation.y;previewShadows.add(foot)
    }
    const reach=Math.max(2.7,...fixtures.map(obj=>obj.position.distanceTo(focus)+3))
    const scale=floor.openAir?Math.max(8,extent.length()*.68,reach):reach
    sun.position.copy(focus).addScaledVector(direction,scale*2);sun.target.position.copy(focus)
    sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.002;sun.shadow.bias=-.00008
    Object.assign(sun.shadow.camera,{left:-scale,right:scale,top:scale,bottom:-scale,near:.03,far:scale*4});sun.shadow.camera.updateProjectionMatrix()
    // The closed room is needed for bounce lighting in the path tracer.
    // For raster previews, omit the lid and shell from the key shadow map.
    if(!floor.openAir)for(const group of g.children)if(!group.userData.id)group.traverse(o=>{o.castShadow=false})
    const disposePreview=()=>{sun.shadow.dispose();previewEnv.dispose();clear(previewShadows)}
    disposeExtras=disposePreview
    const controls=orbit=new OrbitControls(camera,canvas)
    controls.minDistance=.25;controls.maxDistance=Math.max(8,extent.length()*(floor.openAir?3:1));controls.maxPolarAngle=Math.PI*.57
    function raster(){
     const sceneEnv=scene.environment,intensity=scene.environmentIntensity
     scene.environment=previewEnv;scene.environmentIntensity=warm?.43:.53
     scene.add(sun,sun.target,fill,previewShadows)
     renderer.render(scene,camera)
     scene.remove(sun,sun.target,fill,previewShadows)
     scene.environment=sceneEnv;scene.environmentIntensity=intensity
    }
    function preview(){
     if(!alive||running)return
     raster()
     note(!frontReady(floor)?'일부 사진을 읽지 못해 기본 마감을 사용합니다.':'실시간 미리보기 · 재질별 반사와 바닥 그림자 적용')
    }
    function position(offset:number){
     stop()
     if(!single&&floor.id==='v24-fpm1'&&offset===9){
       controls.target.set(center.x+extent.x*.35,1.42,center.z-.98)
       camera.position.set(center.x-extent.x*.44,1.54,center.z-.98)
       camera.lookAt(controls.target);controls.update();preview();return
     }
     if(!single&&floor.openAir&&(offset===9||!target||offset===0)){
       const dist=Math.max(extent.x*.64+extent.z*.36,extent.y*1.2+extent.z*.46,extent.z*.88,6)
       controls.target.copy(center)
       controls.target.y=Math.max(center.y,.95)
       const dir=offset===9?new T.Vector3(.78*(photographedSide(floor)||.4),floor.front?.21:.87,1):new T.Vector3(0,floor.front?.09:.43,1)
       camera.position.copy(controls.target).addScaledVector(dir,dist);camera.lookAt(controls.target);controls.update();preview();return
     }
     const dim=target?Math.max(target.h,target.w*.66)/1000:2
     const goal=single?Math.min(3.72,dim*1.46+.1):offset===9?Math.min(9,Math.max(extent.x,extent.z)*.48):Math.min(9,Math.max(1.04,dim*1.51+(target?.d||0)*.00053))
     const theta=(single?0:-radians(target?.angle||0))+(offset===9?.46:offset)
     let pos=focus.clone(),best=-Infinity
     for(const angle of [0,.29,-.29,.64,-.64,1.2,-1.2,1.8,-1.8,Math.PI]){
       let d=0
       for(let step=1;step<=40;step++){
         const n=goal*step/40,x=focus.x+Math.sin(theta+angle)*n,z=focus.z+Math.cos(theta+angle)*n
         if(!inside(outline,[x,z])||(!single&&floor.blocks.some(b=>b.type!=='access'&&inside(b.poly,[x*1000,z*1000]))))break
         if(!single&&items.some(o=>o!==target&&Math.hypot(o.x/1000-x,o.y/1000-z)<Math.min(o.w,o.d)*.0005))break
         d=n
       }
       const score=d/goal-.23*Math.abs(angle)
       if(score>best){best=score;pos.set(focus.x+Math.sin(theta+angle)*d,0,focus.z+Math.cos(theta+angle)*d)}
     }
     pos.y=Math.min(h-.31,offset===9?2.3:single?focus.y+.32:Math.min(focus.y+dim*.74,Math.max(1.32,focus.y+.45)))
     controls.target.copy(focus);camera.position.copy(pos);camera.lookAt(focus);controls.update();preview()
    }
    controls.addEventListener('change',preview)
    function run(w:number,samples:number){
      stop();running=true;busy(true);controls.enabled=false;note('빛과 재질 계산 준비 중…')
      raf=requestAnimationFrame(()=>{
       try{
        if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('float')
        renderer.setSize(w,w*9/16,false)
        if(!pt){
          const tracer=new WebGLPathTracer(renderer)
          tracer.minSamples=1;tracer.renderDelay=0;tracer.fadeDuration=0;tracer.transmissiveBounces=7
          tracer.filterGlossyFactor=.68;const resolution=(floor.front||floor.id==='v24-fpm1')&&!single?(w>1400?2048:1024):items.some(i=>i.k.startsWith('case-'))&&(single||items.length<=8)?1024:512
          tracer.textureSize.set(resolution,resolution)
          tracer.setScene(scene,camera);pt=tracer
        }
        const tracer=pt
        tracer.bounces=w>=1920&&!floor.openAir?7:5
        tracer.tiles.set(w>1400?4:2,w>1400?3:2)
        tracer.updateCamera();tracer.reset()
        const frame=()=>{
          if(!alive||!running)return
          try{
            tracer.renderSample()
            const n=Math.floor(tracer.samples+.00001)
            if(n>=samples){
              // Use a noise-free same-camera raster pass to identify boundaries.
              // None of its pixels are composited into the path-traced image.
              const guide=new T.WebGLRenderTarget(w,w*9/16,{type:T.HalfFloatType})
              try{
                renderer.setRenderTarget(guide);raster();renderer.setRenderTarget(null)
                denoise.uniforms.guide.value=guide.texture
                denoise.uniforms.film.value=tracer.target.texture
                denoise.uniforms.strength.value=Math.max(.06,Math.min(.24,(floor.openAir?.45:.85)/Math.sqrt(samples)))
                quad.render(renderer)
              }finally{renderer.setRenderTarget(null);denoise.uniforms.guide.value=null;guide.dispose()}
              stop();note('렌더 완료 · '+w+' × '+w*9/16+' px · '+n+'회');return
            }
            note('빛 추적 중 · '+n+' / '+samples+'회');raf=requestAnimationFrame(frame)
          }catch{fail();preview();note('계산 실패 · 미리보기로 복원했습니다.')}
        }
        frame()
       }catch{fail();preview();note('고화질 계산을 시작할 수 없어 미리보기를 표시합니다.')}
      })
    }
    ctrl.current={run,stop:()=>{stop();note('중지됨 · 현재 화면 저장 가능')},camera:position,exposure:n=>{renderer.toneMappingExposure=n;preview()}}
    position((floor.openAir||floor.id==='v24-fpm1'&&!active)&&!single?9:target?.k.startsWith('case-')?.08:.35);enable(true)
   }catch(e){console.error(e);enable(false);fail()}
   return ()=>{alive=false;cancelAnimationFrame(raf);ctrl.current=null;orbit?.dispose();release(pt);disposeExtras();env?.dispose();denoise.dispose();quad.dispose();clear(scene);r?.dispose();r?.forceContextLoss()}
 },[prepared,target,items,floor,single,warm,wood])
 return <Layer title="실사 렌더" close={close}>
 <div className="xpLayout">
  <section className="xpMain">
   <canvas key={[id,single,warm,wood].join('/')} ref={ref} className="renderStage" aria-label="공간 렌더 미리보기"/>
   <div className="xpCaption" role="status">{message}</div>
   <div className="angles">{['정면','왼쪽','오른쪽','공간 전경'].map((name,j)=><button disabled={activeRender||!ready} key={j} onClick={()=>ctrl.current?.camera([0,-.57,.57,9][j])}>{name}</button>)}</div>
  </section>
  <aside className="xpSide">
    <h3>{floor.venue} · {floor.name}</h3>
    {target&&model&&<>
      <label>카메라 중심<select disabled={activeRender} value={id} onChange={e=>focus(e.target.value)}>{items.map((v,j)=><option key={v.id} value={v.id}>{j+1}　{models.find(m=>m.k===v.k)?.name}</option>)}</select></label>
      {!!model.post&&<a className="compare" href={caseUrl(model)} target="_blank" rel="noreferrer"><CasePhoto model={model}/>{model.brand} · 사례 원문 ↗</a>}
      <div className="xpButtons"><button disabled={activeRender} className={!single?'on':''} onClick={()=>solo(false)}>공간 속 배치</button><button disabled={activeRender} className={single?'on':''} onClick={()=>solo(true)}>집기 단독</button></div>
    </>}
    <div className="xpButtons"><button disabled={activeRender} onClick={()=>light(!warm)}>{warm?'따뜻한 조명':'주광'} ↔</button><button disabled={activeRender} onClick={()=>finish(!wood)}>{wood?'오크':'석재'} 바닥 ↔</button></div>
    <label>노출 {ev.toFixed(2)}<input disabled={activeRender} type="range" min=".18" max="2.1" step=".01" value={ev} onChange={e=>{exposure(+e.target.value);ctrl.current?.exposure(+e.target.value)}}/></label>
    <div className="xpButtons"><label>이미지 폭<select disabled={activeRender} value={width} onChange={e=>size(+e.target.value)}>{[640,1280,1920,3840].map(w=><option key={w} value={w}>{w} px</option>)}</select></label>
    <label>빛 추적<select disabled={activeRender} value={count} onChange={e=>samples(+e.target.value)}>{[8,32,64,128,256].map(n=><option key={n} value={n}>{n}회</option>)}</select></label></div>
    {activeRender?<button onClick={()=>ctrl.current?.stop()}>계산 중지</button>:<button className="primary" disabled={!ready} onClick={()=>ctrl.current?.run(width,count)}>고화질 렌더 시작</button>}
    <div className="xpButtons"><button disabled={!ready||activeRender} onClick={()=>{const a=document.createElement('a');a.download=floor.venue+'-렌더.png';a.href=ref.current!.toDataURL();a.click()}}>PNG 저장</button>
    <button disabled={!ready||activeRender} onClick={()=>apply(ref.current!.toDataURL('image/jpeg',.96))}>기획서에 추가</button></div>
    {study.count>0&&!single&&<small>사진 {study.count}장 참고 · {floor.front?'외관':floor.openAir?'야외':study.style} 마감 추정{floor.id==='v24-fpm1'?' · 공간 전경에서 출입구 방향을 확인하세요.':''}</small>}
    <small>사진 기반 기획 모형입니다. 마감과 채광은 가정한 설정입니다. 고화질 계산은 기기의 그래픽 성능에 따라 시간이 걸립니다.</small>
  </aside>
 </div></Layer>
}
