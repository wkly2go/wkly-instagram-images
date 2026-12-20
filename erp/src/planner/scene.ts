import {rig} from './radiance'
import {contact} from './contact'
import {arcadeWall,photographedSide} from './elevations'
import {materialStudy} from './survey'
import {external,images} from './outside'
import {surface} from './surfaces'
import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {mat,box,build,clear} from './fixtures'
import {check,edges,radians,type Floor,type Item} from './geometry'

type Action={choose:(id:string)=>void;move:(id:string,x:number,y:number)=>void;done:()=>void;place?:(x:number,y:number)=>void}
export function envelope(f:Floor,full:boolean){
 if(f.openAir)return external(f,full)
 const g=new T.Group()
 const study=materialStudy(f)
 const shape=new T.Shape(f.outline.map(([x,y])=>new T.Vector2(x/1000,-y/1000)))
 const base=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.085,bevelEnabled:false}),mat(study.ground||'#e5ddca'))
 base.rotation.x=-Math.PI/2;base.position.y=-.085;base.receiveShadow=true;g.add(base)
 const plaster=mat(study.wall||'#f4f1e7'),trim=mat('#685f54'),step=mat('#b59973')
 for(const [index,[a,b]] of edges(f.outline).entries()){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)
  const h=full?f.maxH/1000:(dz<0||dx<0?.135:.40)
  if(full&&f.id==='v24-fpm1'){
   const wall=new T.Group();wall.position.set((a[0]+b[0])/2000,0,(a[1]+b[1])/2000);wall.rotation.y=-Math.atan2(dz,dx)
   if(arcadeWall(wall,f,index,len/1000,h,images))g.add(wall)
  }
  const doors=f.doors
  let spans=[[0,len]]
  for(const [ux,uy,opening] of doors){
    const x=ux-a[0],z=uy-a[1],u=(dx*x+dz*z)/len
    if(Math.abs(x*dz-z*dx)/len>90||u<0||u>len)continue
    spans=spans.flatMap(([start,end])=>[[start,Math.min(end,u-opening*500)],[Math.max(start,u+opening*500),end]]).filter(([start,end])=>end>start)
  }
  for(const [start,end] of spans){
   const k=(start+end)/(2*len),x=(a[0]+k*dx)/1000,z=(a[1]+k*dz)/1000
   box(g,plaster,(end-start)/1000,h,.088,x,h/2,z).rotation.y=-Math.atan2(dz,dx)
   box(g,trim,(end-start)/1000,.014,.091,x,h+.007,z).rotation.y=-Math.atan2(dz,dx)
  }
 }
 for(const t of f.blocks){
   if(t.type!=='stairs'){
     const height=t.type==='column'?f.maxH/1000:t.type==='room'?(full?f.maxH/1000:.54):.016
     const footprint=new T.Shape(t.poly.map(([x,y])=>new T.Vector2(x/1000,-y/1000)))
     const fixed=new T.Mesh(new T.ExtrudeGeometry(footprint,{depth:height,bevelEnabled:false}),t.type==='access'?mat('#efc897'):plaster)
     fixed.rotation.x=-Math.PI/2;fixed.receiveShadow=true;fixed.castShadow=t.type!=='access';g.add(fixed)
     continue
   }
   const [[ax,az],[bx,bz],,[cx,cz]]=t.poly
   const w=Math.hypot(bx-ax,bz-az)/1000,z=Math.hypot(cx-ax,cz-az)/1000
   const part=new T.Group()
   part.position.set((ax+bx+cx-ax)/2000,0,(az+bz+cz-az)/2000)
   part.rotation.y=-Math.atan2(bz-az,bx-ax)
   for(let j=0;j<12;j++){const H=.085*(j+1);box(part,step,w/12,H,z,((j+.5)/12-.5)*w,H/2,0)}
   g.add(part)
 }
 return g
}
export function mount(canvas:HTMLCanvasElement,f:Floor,get:()=>Action,print=false){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:print,alpha:false})
 renderer.outputColorSpace=T.SRGBColorSpace
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
 const scene=new T.Scene()
 scene.background=new T.Color(f.openAir?'#e7eff1':'#eff1ec')
 const camera=new T.OrthographicCamera(-10,10,10,-10,.05,650)
 const boxes=new Map<string,{signature:string;g:T.Group;shade:T.Mesh}>()
 let space=envelope(f,false)
 let mark=new T.Group()
 const center=new T.Box3().setFromPoints(f.outline.map(([x,z])=>new T.Vector3(x/1000,0,z/1000))).getCenter(new T.Vector3())
 const {env,sun,fill,direction}=rig(f)
 scene.environment=env;scene.environmentIntensity=.58
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.93
 const span=Math.max(3,...f.outline.map(([x,z])=>Math.hypot(x/1000-center.x,z/1000-center.z)))+1.6
 sun.position.copy(center).addScaledVector(direction,span*2);sun.target.position.copy(center)
 sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.004;sun.shadow.bias=-.00012
 Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.1,far:span*4});sun.shadow.camera.updateProjectionMatrix()
 scene.add(space,mark,sun,sun.target,fill)
 if(print){
   const plane=new T.Mesh(new T.PlaneGeometry(90,90),mat('#f6f6f1'))
   plane.rotation.x=-Math.PI/2;plane.receiveShadow=true;plane.position.y=f.openAir?-.24:-.11;scene.add(plane)
 }else{
   const p=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.13}))
   p.position.y=f.openAir?-.24:-.11;p.rotation.x=-Math.PI/2;p.receiveShadow=true;scene.add(p)
 }
 const controls=new OrbitControls(camera,canvas)
 controls.maxPolarAngle=1.49;controls.minZoom=.3;controls.maxZoom=6;controls.enableDamping=false
 const draw=()=>renderer.render(scene,camera)
 const fit=(aspect:number)=>{
   const bounds3D=f.openAir?new T.Box3().setFromObject(space):undefined
   if(bounds3D)bounds3D.max.y=Math.max(2.5,bounds3D.max.y)
   const points=bounds3D?[bounds3D.min.x,bounds3D.max.x].flatMap(x=>[bounds3D.min.z,bounds3D.max.z].flatMap(z=>[0,bounds3D.max.y].map(y=>new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse)))):f.outline.flatMap(([x,z])=>[0,Math.max(f.maxH/1000,2.1)].map(y=>new T.Vector3(x/1000,y,z/1000).applyMatrix4(camera.matrixWorldInverse)))
   const bounds=new T.Box3().setFromPoints(points),size=bounds.getSize(new T.Vector3())
   const half=Math.max(size.y,size.x/aspect)*.55
   camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix()
 }
 function resize(){
   const w=print?canvas.width:canvas.clientWidth,h=print?canvas.height:canvas.clientHeight
   if(!w||!h)return
   renderer.setPixelRatio(print?1:Math.min(devicePixelRatio,2));renderer.setSize(w,h,false);camera.updateMatrixWorld();fit(w/h);draw()
 }
 function home(straight=false){
   camera.zoom=1
   if(f.openAir){
     const bbox=new T.Box3().setFromObject(space)
     bbox.max.y=Math.max(2.5,bbox.max.y)
     bbox.getCenter(controls.target)
     camera.position.copy(controls.target).add((straight?new T.Vector3(0,1.5,22):f.front?new T.Vector3(9*(photographedSide(f)||1),8,22):new T.Vector3(10,17,19)).multiplyScalar(Math.max(1,f.ref/13000)))
     camera.lookAt(controls.target);controls.update();resize();return
   }
   controls.target.copy(center).add(new T.Vector3(0,.74,0));camera.position.copy(controls.target).add(new T.Vector3(f.id==='d1'?4:8,16,17).multiplyScalar(Math.max(1,f.ref/18000)))
   camera.lookAt(controls.target);controls.update();resize()
 }
 home();controls.addEventListener('change',draw)
 const observer=print?null:new ResizeObserver(resize)
 observer?.observe(canvas)
 const ray=new T.Raycaster(),ground=new T.Plane(new T.Vector3(0,1,0),0)
 let drag:{id:string;dx:number;dy:number}|undefined
 function pick(e:PointerEvent){
   const b=canvas.getBoundingClientRect()
   ray.setFromCamera(new T.Vector2((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2),camera)
   return ray.ray.intersectPlane(ground,new T.Vector3())
 }
 function down(e:PointerEvent){
   if(e.button!==0||!e.isPrimary)return
   const pt=pick(e);if(!pt)return
   const hit=ray.intersectObjects([...boxes.values()].map(m=>m.g),true)[0]
   if(get().place){e.stopImmediatePropagation();get().place!(pt.x*1000,pt.z*1000);return}
   if(!hit){get().choose('');return}
   let obj=hit.object
   while(obj.parent&&!obj.userData.id)obj=obj.parent
   if(!obj.userData.id)return
   e.stopImmediatePropagation();controls.enabled=false;canvas.setPointerCapture(e.pointerId)
   drag={id:obj.userData.id,dx:pt.x-obj.position.x,dy:pt.z-obj.position.z}
   get().choose(drag.id)
 }
 function move(e:PointerEvent){
   if(!drag)return
   const p=pick(e);if(p)get().move(drag.id,1000*(p.x-drag.dx),1000*(p.z-drag.dy))
 }
 function up(){if(drag){drag=undefined;controls.enabled=true;get().done()}}
 if(!print){
   canvas.addEventListener('pointerdown',down,true);canvas.addEventListener('pointermove',move)
   for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,up)
 }
 return {
   home,zoom(factor:number){camera.zoom=Math.max(.3,Math.min(6,camera.zoom*factor));camera.updateProjectionMatrix();draw()},
   walls(full:boolean){scene.remove(space);clear(space);space=envelope(f,full);scene.add(space);if(f.openAir)home();else draw()},
   update(items:Item[],active:string){
    scene.remove(mark);clear(mark);mark=new T.Group();scene.add(mark)
    for(const [key,node] of boxes)if(!items.some(i=>i.id===key)){scene.remove(node.g,node.shade);clear(node.g);clear(node.shade);boxes.delete(key)}
    for(const i of items){
      const signature=[i.k,i.form,i.w,i.d,i.h,i.mat,i.crop,i.round,i.relief,i.plain,i.noPrint,!!surface(i.k),!!surface(i.k)?.image].join('/')
      let obj=boxes.get(i.id)
      if(!obj||obj.signature!==signature){
        if(obj){scene.remove(obj.g,obj.shade);clear(obj.g);clear(obj.shade)}
        const g=build(i,items.length<=8&&i.k.startsWith('case-')),shade=contact(g,i,false)
        shade.rotation.order='YXZ'
        obj={signature,g,shade};boxes.set(i.id,obj);scene.add(g,shade)
      }
      obj.g.position.set(i.x/1000,0,i.y/1000);obj.g.rotation.y=-radians(i.angle)
      obj.shade.position.x=obj.g.position.x;obj.shade.position.z=obj.g.position.z;obj.shade.rotation.y=obj.g.rotation.y
      if(!print&&i.id===active){
        const wire=new T.BoxHelper(obj.g,check(f,i,items)?0xd53322:0x087659)
        mark.add(wire)
      }
    }
    draw()
   },
   dispose(){
    observer?.disconnect();controls.dispose();canvas.removeEventListener('pointerdown',down,true);canvas.removeEventListener('pointermove',move)
    for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.removeEventListener(event,up)
    env.dispose();sun.shadow.dispose();clear(scene);renderer.dispose();renderer.forceContextLoss()
   }
 }
}
