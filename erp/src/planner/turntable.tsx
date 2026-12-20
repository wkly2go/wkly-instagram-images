import {useLayoutEffect,useRef,useState} from 'react'
import * as T from 'three'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {build,clear} from './fixtures'
import type {Item} from './geometry'

function mount(canvas:HTMLCanvasElement){
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true})
 renderer.setPixelRatio(Math.min(devicePixelRatio,2))
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFSoftShadowMap
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,60)
 const generator=new T.PMREMGenerator(renderer),studio=new RoomEnvironment(),env=generator.fromScene(studio,.04)
 studio.dispose();generator.dispose();scene.environment=env.texture;scene.environmentIntensity=.76
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.89
 const orbit=new OrbitControls(camera,canvas)
 orbit.enablePan=false;orbit.minZoom=.65;orbit.maxZoom=7
 orbit.maxPolarAngle=Math.PI*.97
 const root=new T.Group(),sun=new T.DirectionalLight(0xfffaf4,1.48)
 sun.position.set(-1.8,6.5,3.3);sun.castShadow=true
 Object.assign(sun.shadow.camera,{left:-1.7,right:1.7,top:1.7,bottom:-1.7,near:.1,far:12})
 sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.001;sun.shadow.bias=-.0002
 const base=new T.Mesh(new T.PlaneGeometry(20,20),new T.ShadowMaterial({opacity:.12}))
 base.rotation.x=-Math.PI/2;base.receiveShadow=true
 scene.add(root,base,sun,new T.HemisphereLight(0xffffff,0xf4f4ff,2.06))
 const draw=()=>{base.visible=camera.position.y>=0;renderer.render(scene,camera)}
 orbit.addEventListener('change',draw)
 const resize=()=>{
   const w=canvas.clientWidth,h=canvas.clientHeight
   if(!w||!h)return
   const extent=Math.max(.73,.68*h/w)
   camera.top=extent;camera.bottom=-extent;camera.left=-extent*w/h;camera.right=extent*w/h
   camera.updateProjectionMatrix();renderer.setSize(w,h,false);draw()
 }
 const observer=new ResizeObserver(resize)
 observer.observe(canvas);resize()
 function pose(angle:number){
   camera.zoom=1;camera.position.set(5*Math.sin(angle),angle===0?0:angle===-1?-9:angle===-2?10:1.6,5*Math.cos(angle))
   camera.updateProjectionMatrix();orbit.update();draw()
 }
 pose(.55)
 return {pose,update(i:Item){
   clear(root)
   const subject=build(i,true)
   const extent=Math.max(i.w,i.h,i.d)
   root.scale.setScalar(1000/extent);subject.position.y=-i.h/2000
   root.add(subject);base.position.y=-.5*i.h/extent-.002
   draw()
 },dispose(){observer.disconnect();orbit.dispose();clear(scene);sun.shadow.dispose();env.dispose();renderer.dispose();renderer.forceContextLoss()}}
}
export default function Turntable({source}:{source:Item}){
 const ref=useRef<HTMLCanvasElement>(null),ctrl=useRef<ReturnType<typeof mount>>()
 const [error,fail]=useState(false)
 useLayoutEffect(()=>{
   try{ctrl.current=mount(ref.current!)}catch{fail(true)}
   return ()=>{ctrl.current?.dispose();ctrl.current=undefined}
 },[])
 useLayoutEffect(()=>{try{ctrl.current?.update(source)}catch{fail(true)}},[source])
 useLayoutEffect(()=>ctrl.current?.pose(.55),[source.k])
 if(error)return <p>3D를 표시하려면 브라우저의 그래픽 가속을 켜세요.</p>
 return <><canvas ref={ref} aria-label="아이템 입체 모형"/>
  <div className="turnAngles">{['정면','사선','측면','후면','위','아래'].map((t,j)=><button key={t} onClick={()=>ctrl.current?.pose([0,.62,Math.PI/2,Math.PI,-2,-1][j])}>{t}</button>)}</div></>
}
