import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {RectAreaLightUniformsLib} from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {WebGLPathTracer,GradientEquirectTexture} from 'three-gpu-pathtracer'
import {room} from './room'
import {floors} from './venues'
import {byKind} from './archive'
import {byPost} from './editions'
import {loadPhotos} from './surfaces'
import {materialStudy} from './survey'
import {clear} from './fixtures'
import {contact} from './contact'
import {rig} from './radiance'
import {resolveFilm} from './resolve'
import {visitorLens} from './visitorLens'
import {inside,type Item,type Kind} from './geometry'
type Placed=Item&{postId:number}

export async function visit(canvas:HTMLCanvasElement,floorId:string,rows:Placed[],active:string,
  report:(msg:string)=>void,save:(image:string)=>void){
 const floor=floors.find(v=>v.id===floorId)!
 const lens=visitorLens(floor,rows,active)
 const items=rows.map(row=>{
   const k:Kind=`case-${row.postId}`
   return byKind.has(k)?{...row,k}:row
 })
 const exact=rows.filter(i=>byPost.has(i.postId)).length
 const target=rows.find(i=>i.id===active)||rows.find(i=>i.k==='desk')||rows[0]
 items.sort((a,b)=>Number(b.id===target?.id)-Number(a.id===target?.id))
 const ready=await Promise.race([loadPhotos(items).catch(()=>false),new Promise<boolean>(res=>setTimeout(()=>res(false),6500))])
 if(!canvas.isConnected)return
 const small=innerWidth<720, width=small?768:1440,height=width*9/16
 const count=small?24:112
 const r=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})
 r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=.63
 r.setSize(width,height,false);r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap
 RectAreaLightUniformsLib.init()
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(56,16/9,.035,125)
 const {g,lights,extent}=room(floor,items,false,materialStudy(floor).wood)
 scene.add(g,...lights)
 const env=new GradientEquirectTexture(256)
 env.topColor.set('#abcff2');env.bottomColor.set('#fff1db');env.update()
 env.mapping=T.EquirectangularReflectionMapping;scene.background=scene.environment=env;scene.environmentIntensity=.85
 camera.position.set(...lens.eye);camera.lookAt(...lens.look)
 const orbit=new OrbitControls(camera,canvas)
 orbit.target.set(...lens.look);orbit.enablePan=false;orbit.minDistance=.55
 orbit.maxDistance=camera.position.distanceTo(orbit.target)
 orbit.minPolarAngle=.4;orbit.maxPolarAngle=Math.PI*.52;orbit.update()
 const safe=camera.position.clone()
 const {sun,fill,direction,env:sky}=rig(floor)
 const reach=extent.length()*.56
 sun.target.position.copy(orbit.target);sun.position.copy(orbit.target).addScaledVector(direction,reach*2)
 sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.003;sun.shadow.bias=-.0001
 Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:.01,far:reach*4});sun.shadow.camera.updateProjectionMatrix()
 const shade=new T.Group()
 for(const obj of g.children){
   const item=items.find(i=>i.id===obj.userData.id)
   if(!item){obj.traverse(o=>{o.castShadow=false});continue}
   const shadow=contact(obj as T.Group,item,items.length<=8)
   shadow.position.copy(obj.position);shadow.rotation.order='YXZ';shadow.rotation.y=obj.rotation.y;shade.add(shadow)
 }
 const preview=()=>{
   scene.add(shade,sun,sun.target,fill)
   scene.environment=sky;r.render(scene,camera)
   scene.remove(shade,sun,sun.target,fill);scene.environment=env
 }
 let pt:WebGLPathTracer|undefined,raf=0,timer=0,disposed=false
 const render=resolveFilm(),quad=new FullScreenQuad(render)
 const label=[exact?'상세 모델 '+exact+'개':'',exact<items.length?'추정 모델 '+(items.length-exact)+'개':'',!ready?'일부 기본 마감':''].filter(Boolean).join(' · ')
 const cancel=()=>{clearTimeout(timer);cancelAnimationFrame(raf)}
 const finish=()=>{
   const guide=new T.WebGLRenderTarget(width,height,{type:T.HalfFloatType})
   try{
     r.setRenderTarget(guide);preview();r.setRenderTarget(null)
     render.uniforms.guide.value=guide.texture;render.uniforms.film.value=pt!.target.texture
     render.uniforms.strength.value=small?.21:.152
     quad.render(r)
     canvas.dataset.stage='finished'
     save(canvas.toDataURL('image/jpeg',.945))
     report('빛 계산 완료 · '+label)
   }finally{r.setRenderTarget(null);render.uniforms.guide.value=null;guide.dispose()}
 }
 function fallback(){
   cancel();preview();canvas.dataset.stage='preview';report('실시간 미리보기 · '+label)
 }
 function frame(){
   if(disposed||!canvas.isConnected)return
   try{
     pt!.renderSample()
     const n=Math.floor(pt!.samples+.00001)
     if(n>=count){finish();return}
     if(n!==Number(canvas.dataset.samples)){
       canvas.dataset.samples=String(n)
       report('빛과 그림자를 계산하고 있어요 · '+Math.round(100*n/count)+'%')
     }
     raf=requestAnimationFrame(frame)
   }catch{fallback()}
 }
 function trace(){
   if(disposed||!canvas.isConnected)return
   // Keep a printable raster frame while the progressive pass runs.
   try{save(canvas.toDataURL('image/jpeg',.9))}catch{/* 2D stays available */}
   if(!items.length||!r.extensions.has('EXT_color_buffer_float')||items.length>(small?6:12))return fallback()
   try{
     if(!pt){
       pt=new WebGLPathTracer(r)
       pt.renderDelay=0;pt.minSamples=1;pt.fadeDuration=0;pt.bounces=5
       pt.transmissiveBounces=6;pt.filterGlossyFactor=.65
       const res=small||items.length>5?512:1024
       pt.textureSize.set(res,res);pt.tiles.set(2,2)
       pt.setScene(scene,camera)
     }
     pt.updateCamera();pt.reset();canvas.dataset.stage='tracing';frame()
   }catch{fallback()}
 }
 function update(){
   cancel()
   if(!canvas.isConnected||disposed)return
   const p:[number,number]=[camera.position.x*1000,camera.position.z*1000]
   if(camera.position.y>floor.ceiling/1000-.25||camera.position.y<.25||!inside(floor.outline,p)||
      floor.blocks.some(b=>b.type!=='access'&&inside(b.poly,p))||
      items.some(i=>camera.position.y*1000<i.h+60&&Math.hypot(i.x-p[0],i.y-p[1])<Math.max(i.w,i.d)*.48)){
     camera.position.copy(safe);camera.lookAt(orbit.target)
   }else safe.copy(camera.position)
   preview();canvas.dataset.stage='preview';report('실시간 미리보기 · '+label)
   timer=window.setTimeout(trace,500)
 }
 orbit.addEventListener('change',update)
 update()
 return {dispose(){
   disposed=true;cancel();orbit.dispose()
   if(pt){
     const api=pt as WebGLPathTracer&{_quad?:FullScreenQuad;_renderQuad?:FullScreenQuad;_lowResPathTracer?:{dispose:()=>void}}
     api._renderQuad??=api._quad;api._lowResPathTracer?.dispose();api.dispose()
   }
   sun.shadow.dispose();clear(shade);env.dispose();sky.dispose();clear(scene)
   render.dispose();quad.dispose();r.dispose();r.forceContextLoss()
 }}
}
