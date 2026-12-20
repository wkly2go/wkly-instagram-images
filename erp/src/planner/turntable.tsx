import {useLayoutEffect,useRef,useState} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {build,clear} from './fixtures'
import type {Item} from './geometry'

function mount(canvas:HTMLCanvasElement){
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true})
 renderer.setPixelRatio(Math.min(devicePixelRatio,2))
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFSoftShadowMap
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,60)
 const orbit=new OrbitControls(camera,canvas)
 orbit.enablePan=false;orbit.minZoom=.65;orbit.maxZoom=7
 orbit.maxPolarAngle=Math.PI*.82
 const root=new T.Group(),sun=new T.DirectionalLight(0xfffaf4,1.48)
 sun.position.set(-1.8,6.5,3.3);sun.castShadow=true
 Object.assign(sun.shadow.camera,{left:-1.7,right:1.7,top:1.7,bottom:-1.7,near:.1,far:12})
 sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.001;sun.shadow.bias=-.0002
 const base=new T.Mesh(new T.PlaneGeometry(20,20),new T.ShadowMaterial({opacity:.12}))
 base.rotation.x=-Math.PI/2;base.receiveShadow=true
 scene.add(root,base,sun,new T.HemisphereLight(0xffffff,0xf4f4ff,2.06))
 const draw=()=>renderer.render(scene,camera)
 orbit.addEventListener('change',draw)
 const resize=()=>{
   const w=canvas.clientWidth,h=canvas.clientHeight
   if(!w||!h)return
   const extent=Math.max(.62,.62*h/w)
   camera.top=extent;camera.bottom=-extent;camera.left=-extent*w/h;camera.right=extent*w/h
   camera.updateProjectionMatrix();renderer.setSize(w,h,false);draw()
 }
 const observer=new ResizeObserver(resize)
 observer.observe(canvas);resize()
 function pose(angle:number){
   camera.zoom=1;camera.position.set(5*Math.sin(angle),angle===0?0:.85,5*Math.cos(angle))
   camera.updateProjectionMatrix();orbit.update();draw()
 }
 pose(.28)
 return {pose,update(i:Item){
   clear(root)
   const subject=build(i,true)
   const extent=Math.max(i.w,i.h,i.d)
   root.scale.setScalar(1000/extent);subject.position.y=-i.h/2000
   root.add(subject);base.position.y=-.5*i.h/extent-.002
   draw()
 },dispose(){observer.disconnect();orbit.dispose();clear(scene);sun.shadow.dispose();renderer.dispose();renderer.forceContextLoss()}}
}
export default function Turntable({source}:{source:Item}){
 const ref=useRef<HTMLCanvasElement>(null),ctrl=useRef<ReturnType<typeof mount>>()
 const [error,fail]=useState(false)
 useLayoutEffect(()=>{
   try{ctrl.current=mount(ref.current!)}catch{fail(true)}
   return ()=>{ctrl.current?.dispose();ctrl.current=undefined}
 },[])
 useLayoutEffect(()=>{try{ctrl.current?.update(source)}catch{fail(true)}},[source])
 useLayoutEffect(()=>ctrl.current?.pose(.28),[source.k])
 if(error)return <p>3D를 표시하려면 브라우저의 그래픽 가속을 켜세요.</p>
 return <><canvas ref={ref} aria-label="사진 기반 3D 모형"/>
  <div className="turnAngles">{['정면','사선','측면','후면'].map((t,j)=><button key={t} onClick={()=>ctrl.current?.pose([0,.6,Math.PI/2,Math.PI][j])}>{t}</button>)}</div></>
}
