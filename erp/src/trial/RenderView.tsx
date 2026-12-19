import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { GradientEquirectTexture, ShapedAreaLight, WebGLPathTracer } from 'three-gpu-pathtracer'
import { PlanScene } from '../lib/designPlan3dScene'
import { TextureBank } from '../lib/designPlan3dTex'
import { finishLook } from '../lib/designPlanLook'
import {dress,polish,finishFrame,type LightRig} from './finishing'
import {openingSize} from '../lib/designPlan'
import type { PlanGeometry } from '../lib/designPlan'

// three-gpu-pathtracer 0.0.23 creates _quad, but dispose() reads _renderQuad.
// Keep the compatibility shim local to this tracer and release its preview targets too.
function releaseTracer(pt:WebGLPathTracer){
 const internal=pt as unknown as {
   _quad?:FullScreenQuad;_renderQuad?:FullScreenQuad
   _lowResPathTracer?:{dispose():void;material:T.Material}
   _pathTracer?:{material:T.Material}
   _generator?:{geometry:T.BufferGeometry}
 }
 if(internal._quad&&!internal._renderQuad){
   internal._renderQuad=internal._quad
   internal._lowResPathTracer?.dispose()
   const materials=new Set([internal._pathTracer?.material,internal._lowResPathTracer?.material])
   for(const m of materials)m?.dispose()
   internal._generator?.geometry.dispose()
 }
 pt.dispose()
}

type Controller={view(index:number):void; render(w:number,count:number):void;stop():void;exposure(n:number):void}
export default function RenderView({plan,close}:{plan:PlanGeometry;close():void}){
 const canvas=useRef<HTMLCanvasElement>(null), ctrl=useRef<Controller|null>(null)
 const [message,note]=useState('도면 준비 중…'),[active,set]=useState(false),[ready,readySet]=useState(false)
 const [width,size]=useState(1280),[samples,goal]=useState(128),[exposure,light]=useState(.40)
 const [snapshot]=useState(plan)
 const [rig,lighting]=useState<LightRig>('day'),[detail,status]=useState('마감재 준비 중')
 const [noise,filter]=useState(true)
 const deNoise=useRef(true)

 useEffect(()=>{
  let dead=false
  readySet(false);set(false);status('마감재 준비 중')
  const owned=new Set<T.Material>(),maps=new Set<T.Texture>()
  const evening=rig==='dusk',soft=rig==='soft'
  const el=canvas.current!,bank=new TextureBank(4),model=new PlanScene({tex:s=>bank.get(s)})
  let raf=0,pt:WebGLPathTracer|undefined,r:T.WebGLRenderer|undefined,controls:OrbitControls|undefined,env:GradientEquirectTexture|undefined
  const denoise=finishFrame(), quad=new FullScreenQuad(denoise)
  function stop(){cancelAnimationFrame(raf);set(false)}
  function fail(e:unknown){stop();console.warn(e);note('이 기기에서 고화질 계산을 완료하지 못했습니다. 해상도를 낮추거나 브라우저의 그래픽 가속을 확인하세요.')}
  try{
    model.sync(snapshot,finishLook,null)
    if(model.bounds.isEmpty()){note('먼저 평면에 벽이나 집기를 배치해 주세요.');return ()=>{model.dispose();bank.dispose();quad.dispose();denoise.dispose()}}
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(57,16/9,.025,500)
    r=new T.WebGLRenderer({canvas:el,preserveDrawingBuffer:true,antialias:true,powerPreference:'high-performance'})
    const renderer=r
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=exposure
    renderer.setSize(1280,720,false)
    // The path tracer flattens one material per mesh. Wall top caps share the wall finish here.
    const interior=model.exportRoot('설계안')
    interior.traverse(obj=>{if(obj instanceof T.Mesh && Array.isArray(obj.material))obj.material=obj.material[0]})
    scene.add(interior)
    model.ceilG.visible=true;scene.add(model.ceilG)
    const mid=model.bounds.getCenter(new T.Vector3()),dim=model.bounds.getSize(new T.Vector3())
    const x=mid.x,z=mid.z,w=Math.max(1,dim.x),d=Math.max(1,dim.z),h=snapshot.height/1000||3
    env=new GradientEquirectTexture(256)
    env.topColor.set('#e3eeff');env.bottomColor.set('#fff6ed');env.update()
    env.mapping=T.EquirectangularReflectionMapping;scene.environment=scene.background=env
    scene.environmentIntensity=evening?.18:.62
    if(evening){env.topColor.set('#565f91');env.bottomColor.set('#e6b782');env.update()}
    polish(scene,owned)
    const hasWindow=snapshot.openings.some(o=>o.kind==='window')
    const power=!hasWindow||soft?1:evening?.55:.29
    const lightPanel=(u:number,v:number,y:number,sx:number,sz:number,intensity:number,color:string)=>{
      const panel=new ShapedAreaLight(color,intensity,sx,sz)
      panel.position.set(u,y,v);panel.lookAt(u,.05,v+.0001);scene.add(panel)
    }
    lightPanel(x-.23*w,z+.09*d,h-.06,.23*w,.46*d,7.5*power,evening?'#ffc083':'#fff8f2')
    lightPanel(x+.24*w,z-.18*d,h-.06,.17*w,.35*d,4.5*power,'#ffdfba')
    lightPanel(x,z-.31*d,h-.06,.33*w,.095*d,11*power,'#ffe8c7')
    for(const it of snapshot.items.filter(i=>i.shape==='pendant'||i.shape==='downlight').slice(0,18)){
      const tall=it.h/1000,pendant=it.shape==='pendant'
      const y=pendant?Math.min(h-tall,(it.z||2000)/1000):h-.06
      const size=Math.max(.07,Math.min(it.w,it.d)/1100)
      lightPanel((it.x+(it.rot===90?it.d:it.w)/2)/1000,(it.y+(it.rot===90?it.w:it.d)/2)/1000,y-.006,size,size,evening?19:9,'#ffce88')
    }
    let daylight=false
    // Daylight enters from the windows in the user's plan.
    for(const o of snapshot.openings.filter(o=>o.kind==='window')){
      const wall=snapshot.walls.find(a=>a.id===o.wall);if(!wall)continue
      const ax=wall.x2-wall.x1,az=wall.y2-wall.y1,L=Math.hypot(ax,az)||1
      const u=(wall.x1+ax*o.pos/L)/1000,v=(wall.y1+az*o.pos/L)/1000
      const sign=((x-u)*az-(z-v)*ax)>0?1:-1,nx=sign*az/L,nz=-sign*ax/L
      const opening=openingSize(o,snapshot.height)
      const H=opening.h/1000,Y=opening.sill/1000+H/2
      if(H<=0)continue
      if(!soft&&!daylight){
        const sun=new T.DirectionalLight(evening?'#ffb675':'#fff0d6',evening?2.2:4.6)
        sun.target.position.set(u,Y,v)
        sun.position.set(u-nx*8+ax/L*3.1,Y+(evening?2.3:5.5),v-nz*8+az/L*3.1)
        scene.add(sun,sun.target);daylight=true
      }
      const panel=new ShapedAreaLight(evening?'#c4d5ff':'#e1eeff',evening?1.0:soft?5:6.2,o.width/1000*.95,H*.94)
      panel.position.set(u-nx*(wall.t/2000+.11),Y,v-nz*(wall.t/2000+.11));panel.lookAt(u+nx,Y,v+nz);scene.add(panel)
    }
    const fill=new T.HemisphereLight(0xfff9f0,0xf6d9be,.65)
    const sun=new T.DirectionalLight(0xffedd8,.8)
    sun.position.set(-3,6,3);scene.add(fill);if(!daylight)scene.add(sun)
    const orbit=new OrbitControls(camera,el);controls=orbit
    orbit.minDistance=.08;orbit.maxDistance=Math.max(20,w*3,d*3)
    const preview=()=>{stop();const ev=renderer.toneMappingExposure;renderer.toneMappingExposure=ev*(daylight?.93:1.6);renderer.render(scene,camera);renderer.toneMappingExposure=ev;note('구도 미리보기 · 드래그 회전, 휠 확대, 우클릭 이동')}
    const view=(index:number)=>{
      const pos=[[-.21,.45],[.36,.39],[-.36,.37],[0,-.43]][index]
      const depth=snapshot.walls.length?d:Math.max(w,d)*2.3
      camera.position.set(x+w*pos[0],Math.min(1.51,h*.55),z+depth*pos[1])
      orbit.target.set(x,Math.min(1.10,h*.45),z+(index===3?.22:-.22)*d)
      orbit.update();preview()
    }
    orbit.addEventListener('change',preview)
    const render=(width:number,count:number)=>{
      stop();set(true);note('광원과 표면 계산 중…')
      raf=requestAnimationFrame(()=>{
       try{
        if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('float framebuffer')
        renderer.setSize(width,width*9/16,false)
        renderer.render(scene,camera)
        if(!pt){
          const tracer=new WebGLPathTracer(renderer)
          tracer.minSamples=1;tracer.renderDelay=0;tracer.fadeDuration=0;tracer.bounces=6
          tracer.filterGlossyFactor=.3;tracer.tiles.set(width>=1280?4:2,width>=1280?3:2)
          tracer.textureSize.set(1024,1024)
          pt=tracer;tracer.setScene(scene,camera)
        }else{pt.updateCamera();pt.reset()}
        const tracer=pt
        const frame=()=>{
          try{
            tracer.renderSample()
            const n=Math.floor(tracer.samples+.00001)
            if(n>=count){
              denoise.uniforms.image.value=tracer.target.texture
              denoise.uniforms.noise.value=Math.min(.16,Math.max(.042,.88/Math.sqrt(count)))
              if(deNoise.current)quad.render(renderer)
              note('완료 · '+width+' × '+width*9/16+' px · '+count+'회');set(false);return}
            note('빛 추적 중 · '+n+' / '+count+'회 · '+width+' px')
            raf=requestAnimationFrame(frame)
          }catch(e){fail(e)}
        }
        frame()
       }catch(e){fail(e)}
      })
    }
    ctrl.current={view,render,stop:()=>{stop();note('계산 중지 · 현재 화면을 저장할 수 있습니다.')},exposure:n=>{renderer.toneMappingExposure=n;preview()}}
    view(0)
    dress(scene,maps,()=>dead).then(n=>{
      if(dead)return
      status(n?'기본 질감 일부 사용':'고해상도 질감 · 반사 · 표면 요철')
      preview();readySet(true)
    }).catch(()=>{if(!dead){status('기본 질감');readySet(true)}})
  }catch(e){fail(e)}
  return ()=>{dead=true;cancelAnimationFrame(raf);ctrl.current=null;for(const t of maps)t.dispose();for(const m of owned)m.dispose();controls?.dispose();if(pt)releaseTracer(pt);env?.dispose();model.dispose();bank.dispose();quad.dispose();denoise.dispose();r?.dispose()}
 },[snapshot,rig])
 const download=()=>canvas.current?.toBlob(blob=>{
   if(!blob)return
   const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='ARTERIOR-'+Date.now()+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 },'image/png')
 return <div className="trial-shade"><section className="trial-modal render-panel" role="dialog" aria-label="실사 렌더">
  <div className="studio-title"><h2>실사 렌더 <small>경로 추적 · 시험판</small></h2><button onClick={close}>닫기</button></div>
  <canvas key={rig} ref={canvas}/>
  <div className="studio-title">{['정면','오른쪽','왼쪽','반대편'].map((s,i)=><button key={s} disabled={!ready} onClick={()=>ctrl.current?.view(i)}>{s}</button>)}
    <label>노출 <input type="range" min=".25" max="2.5" step=".05" value={exposure} onChange={e=>{light(+e.target.value);ctrl.current?.exposure(+e.target.value)}}/> {exposure}</label></div>
  <p role="status">{message}</p>
  <div className="studio-title">
   <select aria-label="조명 환경" value={rig} disabled={active} onChange={e=>lighting(e.target.value as LightRig)}><option value="day">창가 자연광</option><option value="dusk">해 질 녘</option><option value="soft">확산 조명</option></select>
   <label><input type="checkbox" disabled={active} checked={noise} onChange={e=>{filter(e.target.checked);deNoise.current=e.target.checked}}/>노이즈 제거</label>
   <select aria-label="해상도"  value={width} disabled={active} onChange={e=>size(+e.target.value)}>{[640,1280,1920,3840].map(w=><option key={w} value={w}>{w} × {w*9/16}</option>)}</select>
   <select aria-label="샘플" value={samples} disabled={active} onChange={e=>goal(+e.target.value)}>{[8,32,64,128,256,512].map(n=><option key={n} value={n}>{n}회</option>)}</select>
   {active?<button onClick={()=>ctrl.current?.stop()}>중지</button>:<button className="trial-primary" disabled={!ready} onClick={()=>ctrl.current?.render(width,samples)}>빛 추적 시작</button>}
   <button disabled={!ready||active} onClick={download}>PNG 저장</button></div>
   <small style={{marginTop:12}}>{detail} · 창과 천장 보조광을 사용합니다. 렌더 창을 연 시점의 도면을 사용합니다. 구도나 노출을 바꾸면 다시 시작하세요. 고해상도는 이 기기의 GPU 성능에 따라 오래 걸릴 수 있습니다. 먼저 640 × 360에서 확인하세요.</small>
 </section></div>
}
