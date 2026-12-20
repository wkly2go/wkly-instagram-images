import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {check,edges,materials,radians,type Floor,type Item} from './geometry'

type Action={choose:(id:string)=>void;move:(id:string,x:number,y:number)=>void;done:()=>void;place?:(x:number,y:number)=>void}
type Surface=T.MeshStandardMaterial
function mat(color:string,roughness=.64,metalness=.02){return new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide})}
function box(parent:T.Group,m:Surface,w:number,h:number,d:number,x:number,y:number,z:number,r=0){
 const g=r?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/3,h/3,d/3)):new T.BoxGeometry(w,h,d)
 const part=new T.Mesh(g,m)
 part.position.set(x,y,z);part.castShadow=true;part.receiveShadow=true;parent.add(part)
 return part
}
function build(i:Item){
 const g=new T.Group(),w=i.w/1000,h=i.h/1000,d=i.d/1000
 const m=mat(materials[i.mat].color,i.mat===4?.36:.58,i.mat===4?.55:.03),cream=mat('#fbf1dc'),black=mat('#313d3b'),bronze=mat('#b28346',.28,.64)
 const B=(material:Surface,W:number,H:number,D:number,x:number,y:number,z:number,r=.009)=>box(g,material,W*w,H*h,D*d,x*w,y*h,z*d,r)
 function cylinder(s:Surface,W:number,H:number,D:number,x:number,y:number,z:number){
   const q=new T.Mesh(new T.CylinderGeometry(1,1,H*h,48),s)
   q.scale.set(W*w/2,1,D*d/2);q.position.set(x*w,y*h,z*d);q.castShadow=q.receiveShadow=true;g.add(q)
 }
 const bottles=(x:number,y:number,z:number)=>{
   for(const j of [-1,0,1]){
    const col=j===0?bronze:j===-1?black:cream
    B(col,.044,.057,.104,x+j*.079,y+.0285,z)
    B(black,.021,.016,.065,x+j*.079,y+.065,z)
   }
 }
 switch(i.k){
  case 'island':
   cylinder(black,.88,.06,.88,0,.03,0);cylinder(m,.97,.81,.97,0,.465,0);cylinder(bronze,.99,.022,.99,0,.88,0);cylinder(cream,1,.036,1,0,.909,0);bottles(0,.927,0);break
  case 'desk':case 'info':
   B(black,.91,.09,.86,0,.045,0);B(m,.96,.765,.91,0,.467,0,.022)
   for(let j=0;j<24;j++)B(m,.018,.70,.032,(j-11.5)*.039,.47,.462,.004)
   B(bronze,.98,.021,.96,0,.86,0)
   B(cream,1,.057,1,0,.8985,0,.014);bottles(-.25,.927,0);bottles(.21,.927,0);break
  case 'shelf':
   for(const x of [-.47,.47])for(const z of [-.44,.44])B(black,.027,1,.07,x,.5,z)
   for(const y of [.1,.36,.62,.88]){B(m,1,.026,1,0,y,0);bottles(-.21,y+.013,0);bottles(.21,y+.013,0)}
   break
  case 'arch':case 'photo':{
   const shape=new T.Shape()
   const r=Math.min(w/2,h*.43),y=h-r
   shape.moveTo(-w/2,0);shape.lineTo(-w/2,y);shape.quadraticCurveTo(-w/2,h,-w/2+r,h)
   shape.lineTo(w/2-r,h);shape.quadraticCurveTo(w/2,h,w/2,y);shape.lineTo(w/2,0);shape.closePath()
   const part=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.18*d,bevelEnabled:false,curveSegments:24}),m)
   part.position.z=-d*.49;part.castShadow=part.receiveShadow=true;g.add(part)
   B(m,.98,.052,1,0,.026,0)
   if(i.k==='arch'){
    B(m,.96,.27,.94,0,.17,0)
    for(const j of [.32,.525,.73]){B(cream,.82,.025,.80,0,j,.085);bottles(0,j+.013,.15)}
   }else{
    const q=new T.Mesh(new T.TorusGeometry(Math.min(w,h)*.21,.024,12,48),cream)
    q.position.set(0,h*.58,-d*.27);g.add(q)
   }
   break}
  case 'rail':
   cylinder(m,1,.058,1,0,.029,0)
   for(const x of [-.35,.35])B(bronze,.027,.935,.039,x,.525,0)
   B(bronze,.74,.021,.038,0,.989,0)
   for(let k=-2;k<=2;k++)B(k%2?m:cream,.053,.58,.445,.123*k,.666,0,.02)
   break
  case 'event':
   B(m,1,.42,1,0,.21,0);B(cream,1,.024,1,0,.43,0)
   for(const x of [-.445,.445])B(bronze,.025,.48,.05,x,.68,-.29)
   B(m,1,.112,.98,0,.944,0,.03);bottles(0,.442,0);break
  case 'sign':
   B(black,1,.04,1,0,.02,0)
   B(m,.95,.96,.18,0,.52,0,.021)
   for(let k=0;k<3;k++)B(cream,.68-.115*k,.025,.025,-.057*k,.76-.066*k,.097,.002)
 }
 g.userData.id=i.id
 return g
}
function clear(obj:T.Object3D){
 const materials=new Set<T.Material>()
 obj.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Line){o.geometry.dispose();if(Array.isArray(o.material))o.material.forEach(m=>materials.add(m));else materials.add(o.material)}})
 for(const m of materials)m.dispose()
 obj.clear()
}
function envelope(f:Floor,full:boolean){
 const g=new T.Group()
 const shape=new T.Shape(f.outline.map(([x,y])=>new T.Vector2(x/1000,-y/1000)))
 const base=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.085,bevelEnabled:false}),mat('#e5ddca'))
 base.rotation.x=-Math.PI/2;base.position.y=-.085;base.receiveShadow=true;g.add(base)
 const plaster=mat('#f4f1e7'),trim=mat('#685f54'),step=mat('#b59973')
 for(const [a,b] of edges(f.outline)){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)
  const h=full?f.maxH/1000:(dz<0||dx<0?.135:.40)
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
 scene.background=new T.Color('#eff1ec')
 const camera=new T.OrthographicCamera(-10,10,10,-10,.05,140)
 const boxes=new Map<string,{signature:string;g:T.Group}>()
 let space=envelope(f,false)
 let mark=new T.Group()
 const center=new T.Box3().setFromPoints(f.outline.map(([x,z])=>new T.Vector3(x/1000,0,z/1000))).getCenter(new T.Vector3())
 const lighting=new T.HemisphereLight(0xfff8ee,0xd7e3f0,1.88)
 const sun=new T.DirectionalLight(0xfff7e6,2.15)
 sun.position.copy(center).add(new T.Vector3(-5,10,4));sun.target.position.copy(center)
 sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.normalBias=.012
 Object.assign(sun.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:.25,far:46});sun.shadow.camera.updateProjectionMatrix()
 const back=new T.DirectionalLight(0xfffcf5,.81);back.position.set(4,5,-6)
 scene.add(space,mark,sun,sun.target,lighting,back)
 if(print){
   const plane=new T.Mesh(new T.PlaneGeometry(90,90),mat('#f6f6f1'))
   plane.rotation.x=-Math.PI/2;plane.receiveShadow=true;plane.position.y=-.11;scene.add(plane)
 }else{
   const p=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.13}))
   p.position.y=-.11;p.rotation.x=-Math.PI/2;p.receiveShadow=true;scene.add(p)
 }
 const controls=new OrbitControls(camera,canvas)
 controls.maxPolarAngle=1.49;controls.minZoom=.3;controls.maxZoom=6;controls.enableDamping=false
 const draw=()=>renderer.render(scene,camera)
 const fit=(aspect:number)=>{
   const points=f.outline.flatMap(([x,z])=>[0,Math.max(f.maxH/1000,2.1)].map(y=>new T.Vector3(x/1000,y,z/1000).applyMatrix4(camera.matrixWorldInverse)))
   const bounds=new T.Box3().setFromPoints(points),size=bounds.getSize(new T.Vector3())
   const half=Math.max(size.y,size.x/aspect)*.55
   camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix()
 }
 function resize(){
   const w=print?canvas.width:canvas.clientWidth,h=print?canvas.height:canvas.clientHeight
   if(!w||!h)return
   renderer.setPixelRatio(print?1:Math.min(devicePixelRatio,2));renderer.setSize(w,h,false);camera.updateMatrixWorld();fit(w/h);draw()
 }
 function home(){
   camera.zoom=1
   controls.target.copy(center).add(new T.Vector3(0,.74,0));camera.position.copy(controls.target).add(new T.Vector3(f.id==='d1'?4:8,16,17))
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
   walls(full:boolean){scene.remove(space);clear(space);space=envelope(f,full);scene.add(space);draw()},
   update(items:Item[],active:string){
    scene.remove(mark);clear(mark);mark=new T.Group();scene.add(mark)
    for(const [key,node] of boxes)if(!items.some(i=>i.id===key)){scene.remove(node.g);clear(node.g);boxes.delete(key)}
    for(const i of items){
      const signature=[i.k,i.w,i.d,i.h,i.mat].join('/')
      let obj=boxes.get(i.id)
      if(!obj||obj.signature!==signature){
        if(obj){scene.remove(obj.g);clear(obj.g)}
        obj={signature,g:build(i)};boxes.set(i.id,obj);scene.add(obj.g)
      }
      obj.g.position.set(i.x/1000,0,i.y/1000);obj.g.rotation.y=-radians(i.angle)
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
    sun.shadow.dispose();clear(scene);renderer.dispose();renderer.forceContextLoss()
   }
 }
}
